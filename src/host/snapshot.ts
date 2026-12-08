import { existsSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { isAbsolute, join, relative } from 'node:path';
import { compareIssues, isIncludedNote, validate, type Issue } from 'tag-ontology';
import { readDictionary } from 'tag-ontology/vault';
import { dictionaryLocation, type DictionaryLocation } from './dictionary.ts';
import { collectDocuments, type DocumentInfo } from './documents.ts';
import { ConfigError, DEFAULT_EXCLUDE, readProjectScope } from './project.ts';
import { findVault, readVaultConfig, vaultExcludes, vaultLayout, type VaultConfig } from './vault.ts';

/** Whether a snapshot represents the opened project folder or its connected vault. */
export type Source = 'project' | 'vault';

/** Complete read-only view of a project or vault folder sent to the webview. */
export interface Snapshot {
  source: Source;
  root: string;
  dictionary: DictionaryLocation;
  raw: unknown;
  hash: string | null;
  documents: DocumentInfo[];
  issues: Issue[];
  errors: string[];
  configured: boolean;
  vault: string | null;
}

const WATCHED_FILES = new Set([
  '.tow/config.json',
  '.tow/documents.json',
  '.tow/documents.local.json',
  'tow/config.json',
  'tow.json',
]);

function toPosix(path: string): string {
  return path.replaceAll('\\', '/');
}

function resolveScope(root: string): {
  configured: boolean;
  config: VaultConfig | null;
  scope: { exclude: string[]; docs: string[] };
  errors: string[];
} {
  const errors: string[] = [];
  if (vaultLayout(root) !== 'plain') {
    try {
      const config = readVaultConfig(root);
      return {
        configured: true,
        config,
        scope: { exclude: vaultExcludes(root, config), docs: [] },
        errors,
      };
    } catch (error) {
      if (!(error instanceof ConfigError)) {
        throw error;
      }
      errors.push(error.message);
      return {
        configured: true,
        config: null,
        scope: { exclude: [], docs: [] },
        errors,
      };
    }
  }

  const configured = existsSync(join(root, '.tow', 'config.json'));
  try {
    const projectScope = readProjectScope(root);
    return {
      configured,
      config: null,
      scope: { exclude: projectScope.exclude, docs: projectScope.docs },
      errors,
    };
  } catch (error) {
    if (!(error instanceof ConfigError)) {
      throw error;
    }
    errors.push(error.message);
    return {
      configured,
      config: null,
      scope: { exclude: [...DEFAULT_EXCLUDE], docs: [] },
      errors,
    };
  }
}

function readDictionarySnapshot(
  root: string,
  config: VaultConfig | null,
): { dictionary: DictionaryLocation; raw: unknown; hash: string | null; issues: Issue[] } {
  const dictionary = dictionaryLocation(root, config);
  if (!dictionary.exists) {
    return { dictionary, raw: undefined, hash: null, issues: [] };
  }
  const file = readDictionary(dictionary.file);
  const issues = [...file.issues];
  if (file.raw !== undefined) {
    issues.push(...validate(file.raw));
  }
  return { dictionary, raw: file.raw, hash: file.hash, issues };
}

function resolveConnectedVault(
  root: string,
  source: Source,
  env: Readonly<Record<string, string | undefined>>,
  home: string,
  errors: string[],
): string | null {
  if (source !== 'project') {
    return null;
  }
  try {
    const found = findVault(root, env, home);
    return found && found.root !== root ? found.root : null;
  } catch (error) {
    if (!(error instanceof ConfigError)) {
      throw error;
    }
    errors.push(error.message);
    return null;
  }
}

/**
 * Read a {@link Snapshot} of the project or vault at `root`.
 * Config, overlay, and vault-connection errors are collected in `errors` without aborting the snapshot.
 */
export function readSnapshot(
  root: string,
  source: Source,
  env: Readonly<Record<string, string | undefined>> = process.env,
  home: string = homedir(),
): Snapshot {
  const realRoot = realpathSync(root);
  const { configured, config, scope, errors } = resolveScope(realRoot);
  const dict = readDictionarySnapshot(realRoot, config);
  const collected = collectDocuments(realRoot, scope);
  errors.push(...collected.errors);
  const vault = resolveConnectedVault(realRoot, source, env, home, errors);

  return {
    source,
    root: realRoot,
    dictionary: dict.dictionary,
    raw: dict.raw,
    hash: dict.hash,
    documents: collected.documents,
    issues: [...dict.issues, ...collected.issues].sort(compareIssues),
    errors,
    configured,
    vault,
  };
}

/** Return whether a root-relative path is a file whose changes affect `snapshot`. */
export function isWatched(path: string, snapshot: Snapshot): boolean {
  const relativePath = toPosix(path);
  return (
    isIncludedNote(relativePath) ||
    WATCHED_FILES.has(relativePath) ||
    relativePath === toPosix(relative(snapshot.root, snapshot.dictionary.file))
  );
}

/** Absolute file of a document listed in `snapshot`, or `null` for any path not in its `documents`. */
export function documentFile(snapshot: Snapshot, path: string): string | null {
  return snapshot.documents.some(document => document.path === path) ? join(snapshot.root, path) : null;
}

/** Root-relative POSIX path of `file` when it is an included note inside `root`, otherwise `null`. */
export function noteInRoot(root: string, file: string): string | null {
  const rel = toPosix(relative(root, file));
  if (rel === '' || isAbsolute(rel) || rel.split('/')[0] === '..') {
    return null;
  }
  return isIncludedNote(rel) ? rel : null;
}
