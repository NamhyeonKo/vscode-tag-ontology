import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** Error raised when `.tow/config.json` cannot be read or fails TOW validation. */
export class ConfigError extends Error {
  constructor(message?: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'ConfigError';
  }
}

/** Default folder/glob exclusions applied when a workspace has no `.tow/config.json`. */
export const DEFAULT_EXCLUDE: readonly string[] = Object.freeze(['node_modules', 'dist', 'build', 'out', 'coverage']);

/** Project document scope resolved from `.tow/config.json` or unconfigured defaults. */
export interface ProjectScope {
  configured: boolean;
  exclude: string[];
  docs: string[];
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(item => typeof item === 'string');
}

/**
 * Read the TOW project scope from `<root>/.tow/config.json`.
 * Returns unconfigured defaults only when the config file does not exist (`ENOENT`).
 */
export function readProjectScope(root: string): ProjectScope {
  const configPath = join(root, '.tow', 'config.json');
  let text: string;
  try {
    text = readFileSync(configPath, 'utf8');
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      return { configured: false, exclude: [...DEFAULT_EXCLUDE], docs: [] };
    }
    throw new ConfigError(`can't read ${configPath}: ${errorMessage(error)}`, { cause: error });
  }

  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (error) {
    throw new ConfigError(`can't read ${configPath}: ${errorMessage(error)}`, { cause: error });
  }

  if (!isRecord(raw)) {
    throw new ConfigError(`${configPath} must hold a JSON object`);
  }
  if (raw.kind !== 'project') {
    throw new ConfigError(`${configPath}: expected kind "project"`);
  }

  const docs = raw.docs === undefined ? [] : raw.docs;
  const exclude = raw.exclude === undefined ? [] : raw.exclude;
  if (!isStringArray(docs) || !isStringArray(exclude)) {
    throw new ConfigError('project config docs and exclude must be lists of strings');
  }

  return { configured: true, exclude: [...exclude], docs: [...docs] };
}

/** Return whether a project-relative POSIX path falls inside the configured `docs` prefixes. */
export function inDocs(path: string, docs: readonly string[]): boolean {
  return !docs.length || docs.some(doc => {
    const trimmed = doc.replace(/\/+$/, '');
    return path === trimmed || path.startsWith(`${trimmed}/`);
  });
}
