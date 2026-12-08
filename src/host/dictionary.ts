import { mkdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import {
  Ontology,
  apply,
  conflicts,
  isShapeIssue,
  isWellFormed,
  serialize,
  validate,
  type Change,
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

  return { ok: true, hash: writeDictionary(file, latest, { eol }) };
}
