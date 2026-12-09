import { mkdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import {
  Ontology,
  apply,
  conflicts,
  isShapeIssue,
  isWellFormed,
  nameError,
  serialize,
  validate,
  type Change,
  type Draft,
  type RawDictionary,
} from 'tag-ontology';
import { findDictionary, writeDictionary } from 'tag-ontology/vault';
import { errorMessage, isErrno, readUtf8, type VaultConfig } from './vault.ts';

/** Target location for a folder's tag dictionary and whether a file exists there. */
export interface DictionaryLocation {
  file: string;
  exists: boolean;
}

/** Result of attempting to apply and persist a batch of dictionary changes. */
export type SaveResult =
  | { ok: true; hash: string }
  | { ok: false; reason: 'missing' }
  | { ok: false; reason: 'conflict'; tags: string[] }
  | { ok: false; reason: 'invalid'; message: string };

/** Result of preparing `add` changes to import a vault concept (and optionally its ancestors). */
export type ImportResult = { ok: true; changes: Change[] } | { ok: false; message: string };

interface VaultEntry {
  description: string;
  aliases: string[];
  broader: string[];
  related: string[];
  facet?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function stringList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
}

function vaultEntry(vault: RawDictionary, tag: string): VaultEntry | null {
  const value: unknown = Object.getOwnPropertyDescriptor(vault, tag)?.value;
  if (!isRecord(value) || typeof value.description !== 'string') {
    return null;
  }
  return {
    description: value.description,
    aliases: stringList(value.aliases),
    broader: stringList(value.broader),
    related: stringList(value.related),
    ...(typeof value.facet === 'string' ? { facet: value.facet } : {}),
  };
}

function indexProjectKeys(project: RawDictionary): Map<string, string> {
  const keys = new Map<string, string>();
  for (const key of Object.keys(project)) {
    const lower = key.toLowerCase();
    if (!keys.has(lower)) {
      keys.set(lower, key);
    }
  }
  return keys;
}

function indexProjectNames(project: RawDictionary, projectKeys: ReadonlyMap<string, string>): Map<string, string> {
  const claimed = new Map(projectKeys);
  for (const key of Object.keys(project)) {
    const value: unknown = Object.getOwnPropertyDescriptor(project, key)?.value;
    if (!isRecord(value)) {
      continue;
    }
    for (const alias of stringList(value.aliases)) {
      const lower = alias.toLowerCase();
      if (!claimed.has(lower)) {
        claimed.set(lower, key);
      }
    }
  }
  return claimed;
}

function collectMissingBroader(
  projectKeys: ReadonlyMap<string, string>,
  vault: RawDictionary,
  tag: string,
): string[] {
  const root = vaultEntry(vault, tag);
  if (!root) {
    return [];
  }
  const missing: string[] = [];
  const visited = new Set<string>();
  const visiting = new Set<string>([tag]);
  const visit = (name: string): void => {
    if (visited.has(name) || visiting.has(name) || projectKeys.has(name.toLowerCase())) {
      return;
    }
    const entry = vaultEntry(vault, name);
    if (!entry) {
      return;
    }
    visiting.add(name);
    for (const parent of entry.broader) {
      visit(parent);
    }
    visiting.delete(name);
    visited.add(name);
    missing.push(name);
  };
  for (const parent of root.broader) {
    visit(parent);
  }
  return missing;
}

function importFailure(requestedTag: string, conceptName: string, reason: string): { ok: false; message: string } {
  const prefix = conceptName === requestedTag ? `#${requestedTag}` : `#${requestedTag}: #${conceptName}`;
  return { ok: false, message: `${prefix}: ${reason}` };
}

function resolveTargets(
  targets: readonly string[],
  allowedImported: ReadonlySet<string>,
  projectKeys: ReadonlyMap<string, string>,
): string[] {
  const resolved: string[] = [];
  const seen = new Set<string>();
  for (const target of targets) {
    const mapped = allowedImported.has(target) ? target : projectKeys.get(target.toLowerCase());
    if (mapped !== undefined && !seen.has(mapped)) {
      seen.add(mapped);
      resolved.push(mapped);
    }
  }
  return resolved;
}

function isFile(path: string): boolean {
  try {
    return statSync(path, { throwIfNoEntry: false })?.isFile() ?? false;
  } catch {
    return false;
  }
}

/**
 * Resolve the project or vault tag dictionary file path for `root` and report whether it exists.
 * Plain folders fall back to `.tow/tag-dictionary.json` when none of the core locations exist.
 */
export function dictionaryLocation(root: string, vault: VaultConfig | null): DictionaryLocation {
  if (vault !== null) {
    const file = join(root, vault.tagDictionary);
    return { file, exists: isFile(file) };
  }
  const found = findDictionary(root);
  if (isFile(found)) {
    return { file: found, exists: true };
  }
  return { file: join(root, '.tow/tag-dictionary.json'), exists: false };
}

/** Create an empty tag dictionary at `file`, creating parent directories and failing if it exists. */
export function createDictionary(file: string): void {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, serialize({}), { encoding: 'utf8', flag: 'wx' });
}

/**
 * Re-read `file`, check each change against concurrent edits since `base`, validate the resulting
 * ontology, and atomically write the updated dictionary preserving CRLF or LF line endings.
 * Never throws for an unwritable file: that comes back as an `invalid` result.
 */
export function saveChanges(file: string, changes: readonly Change[], base: RawDictionary): SaveResult {
  let text: string;
  try {
    text = readUtf8(file);
  } catch (error) {
    if (isErrno(error, 'ENOENT')) {
      return { ok: false, reason: 'missing' };
    }
    return { ok: false, reason: 'invalid', message: errorMessage(error) };
  }

  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (error) {
    return { ok: false, reason: 'invalid', message: errorMessage(error) };
  }

  const issues = validate(raw);
  if (!isWellFormed(raw, issues)) {
    const shapeIssue = issues.find(isShapeIssue);
    return { ok: false, reason: 'invalid', message: shapeIssue?.message ?? 'Invalid tag dictionary.' };
  }

  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  let latest: RawDictionary = raw;
  let seen: RawDictionary = base;
  try {
    for (const change of changes) {
      const hit = conflicts(seen, latest, change);
      if (hit.length > 0) {
        return { ok: false, reason: 'conflict', tags: hit };
      }
      latest = apply(latest, change);
      seen = apply(seen, change);
    }
    new Ontology(latest, []);
  } catch (error) {
    return { ok: false, reason: 'invalid', message: errorMessage(error) };
  }

  try {
    return { ok: true, hash: writeDictionary(file, latest, { eol }) };
  } catch (error) {
    // A write that fails (read-only folder, full disk) is answered like any refusal, so callers always have a reply to post.
    return { ok: false, reason: 'invalid', message: errorMessage(error) };
  }
}

/**
 * Return all vault ancestors of `tag` that are absent from `project` (case-insensitive),
 * ordered parents before children.
 */
export function missingBroader(project: RawDictionary, vault: RawDictionary, tag: string): string[] {
  return collectMissingBroader(indexProjectKeys(project), vault, tag);
}

function collectImportEntries(
  project: RawDictionary,
  projectKeys: ReadonlyMap<string, string>,
  vault: RawDictionary,
  tag: string,
  withBroader: boolean,
): { ok: true; entries: Array<{ name: string; entry: VaultEntry }> } | { ok: false; message: string } {
  const claimed = indexProjectNames(project, projectKeys);
  const toImport = withBroader ? [...collectMissingBroader(projectKeys, vault, tag), tag] : [tag];
  const entries: Array<{ name: string; entry: VaultEntry }> = [];

  for (const name of toImport) {
    const entry = vaultEntry(vault, name);
    if (!entry) {
      return importFailure(tag, name, 'not found in the vault dictionary.');
    }
    const invalid = nameError(name, project);
    if (invalid !== undefined) {
      return importFailure(tag, name, invalid);
    }
    const candidates = [name, ...entry.aliases];
    for (const candidate of candidates) {
      const holder = claimed.get(candidate.toLowerCase());
      if (holder !== undefined) {
        return importFailure(tag, name, `"${candidate}" is already a name of #${holder}, ignoring case.`);
      }
    }
    for (const candidate of candidates) {
      const lower = candidate.toLowerCase();
      if (!claimed.has(lower)) {
        claimed.set(lower, name);
      }
    }
    entries.push({ name, entry });
  }

  return { ok: true, entries };
}

/**
 * Build ordered `add` changes to import `tag` (and optionally its missing broader ancestors)
 * from `vault` into `project`, checking case-insensitive name/alias collisions.
 */
export function importChanges(
  project: RawDictionary,
  vault: RawDictionary,
  tag: string,
  withBroader: boolean,
): ImportResult {
  if (!vaultEntry(vault, tag)) {
    return { ok: false, message: `#${tag}: not found in the vault dictionary.` };
  }

  const projectKeys = indexProjectKeys(project);
  const collected = collectImportEntries(project, projectKeys, vault, tag, withBroader);
  if (!collected.ok) {
    return collected;
  }

  const importedSet = new Set(collected.entries.map(item => item.name));
  const addedSoFar = new Set<string>();
  const deferredRelated = new Map<string, string[]>();
  const changes: Change[] = [];

  for (const { name, entry } of collected.entries) {
    const parents = resolveTargets(entry.broader, importedSet, projectKeys);
    for (const target of entry.related) {
      if (target !== name && importedSet.has(target) && !addedSoFar.has(target)) {
        const pending = deferredRelated.get(target);
        if (pending) {
          pending.push(name);
        } else {
          deferredRelated.set(target, [name]);
        }
      }
    }
    const relatedCandidates = [...entry.related, ...(deferredRelated.get(name) ?? [])];
    const related = resolveTargets(relatedCandidates, addedSoFar, projectKeys);
    const draft: Draft = {
      name,
      description: entry.description,
      aliases: [...entry.aliases],
      parents,
      children: [],
      related,
      ...(entry.facet !== undefined ? { facet: entry.facet } : {}),
    };
    changes.push({ kind: 'add', draft });
    addedSoFar.add(name);
  }

  return { ok: true, changes };
}
