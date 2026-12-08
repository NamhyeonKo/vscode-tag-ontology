import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { basename, dirname, extname, isAbsolute, join, resolve, sep } from 'node:path';
import { ConfigError } from './project.ts';

/** Recognized TOW vault layout variants. */
export type VaultLayout = 'tow' | 'dot' | 'legacy' | 'plain';

/** Effective TOW vault configuration merged over layout defaults. */
export type VaultConfig = Record<
  | 'projects'
  | 'areas'
  | 'resources'
  | 'archives'
  | 'projectArchive'
  | 'tagDictionary'
  | 'categoryDictionary'
  | 'inbox'
  | 'attachments'
  | 'dailyNotes'
  | 'misc'
  | 'scope',
  string
>;

/** Resolved vault connection returned by {@link findVault}. */
export interface ConnectedVault {
  root: string;
  source: 'ancestor' | 'TOW_VAULT' | 'user';
}

const DEFAULTS: VaultConfig = {
  projects: '01_Projects',
  areas: '02_Areas',
  resources: '03_Resources',
  archives: '04_Archives',
  projectArchive: 'archive',
  tagDictionary: 'Tag-Dictionary.json',
  categoryDictionary: 'Category-Dictionary.md',
  inbox: '00_Inbox',
  attachments: '99_Etc/attachments',
  dailyNotes: '02_Areas/daily-notes',
  misc: '99_Etc',
  scope: 'para',
};

const TOW_DEFAULTS: VaultConfig = {
  ...DEFAULTS,
  tagDictionary: 'tow/tag-dictionary.json',
  categoryDictionary: 'tow/category-dictionary.json',
};

const DOT_DEFAULTS: VaultConfig = {
  ...DEFAULTS,
  tagDictionary: '.tow/tag-dictionary.json',
  categoryDictionary: '.tow/category-dictionary.json',
};

const PARA = ['projects', 'areas', 'resources', 'archives'] as const;
const FOLDER_KEYS = new Set(['projects', 'areas', 'resources', 'archives', 'projectArchive', 'inbox', 'misc']);
const WORKFLOW_PATHS = new Set(['attachments', 'dailyNotes']);
const DICTIONARY_PATHS = new Set(['categoryDictionary', 'tagDictionary']);
const SCOPES = ['para', 'vault'] as const;
const CONFIG_KEYS = new Set(Object.keys(DEFAULTS));
const UTF8_DECODER = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

/** @internal Format an unknown thrown value into a concise message. */
export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** @internal Return whether `error` carries the given Node errno code. */
export function isErrno(error: unknown, code: string): boolean {
  return error instanceof Error && 'code' in error && error.code === code;
}

/** @internal Read a file as strict UTF-8, throwing on invalid byte sequences like Python. */
export function readUtf8(path: string): string {
  return UTF8_DECODER.decode(readFileSync(path));
}

/** @internal Resolve symlinks along the longest existing prefix, matching Python `Path.resolve()`. */
export function resolvePath(path: string): string {
  const abs = resolve(path);
  const tail: string[] = [];
  let current = abs;
  for (;;) {
    try {
      const real = realpathSync(current);
      return tail.length > 0 ? join(real, ...tail.reverse()) : real;
    } catch {
      const parent = dirname(current);
      if (parent === current) {
        return abs;
      }
      tail.push(basename(current));
      current = parent;
    }
  }
}

/** @internal Return whether `child` is `parent` or inside `parent`, matching Python `is_relative_to`. */
export function isRelativeTo(child: string, parent: string): boolean {
  const normalizedParent = resolve(parent);
  const normalizedChild = resolve(child);
  if (normalizedChild === normalizedParent) {
    return true;
  }
  const prefix = normalizedParent.endsWith(sep) ? normalizedParent : `${normalizedParent}${sep}`;
  return normalizedChild.startsWith(prefix);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFile(path: string): boolean {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
}

function isDir(path: string): boolean {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

function configKind(path: string): string | null {
  let raw: unknown;
  try {
    raw = JSON.parse(readUtf8(path));
  } catch {
    return null;
  }
  if (!isRecord(raw)) {
    return null;
  }
  return typeof raw.kind === 'string' ? raw.kind : null;
}

function isEmptyPluginDictionary(path: string): boolean {
  let value: unknown;
  try {
    value = JSON.parse(readUtf8(path));
  } catch {
    return false;
  }
  return isRecord(value) && Object.keys(value).length === 0;
}

function isLegacyVault(folder: string): boolean {
  if (isFile(join(folder, 'tow.json')) || isFile(join(folder, 'Category-Dictionary.md'))) {
    return true;
  }
  const tagDictionary = join(folder, 'Tag-Dictionary.json');
  return isFile(tagDictionary) && !isEmptyPluginDictionary(tagDictionary);
}

/** Return the first recognized TOW vault layout for `folder`, or `'plain'` when none matches. */
export function vaultLayout(folder: string): VaultLayout {
  if (configKind(join(folder, 'tow', 'config.json')) === 'vault') {
    return 'tow';
  }
  if (configKind(join(folder, '.tow', 'config.json')) === 'vault') {
    return 'dot';
  }
  if (isLegacyVault(folder)) {
    return 'legacy';
  }
  return 'plain';
}

function validateSetting(key: string, value: unknown): string {
  if (typeof value !== 'string' || value.length === 0) {
    throw new ConfigError(`${key}: must be a non-empty string`);
  }
  if (FOLDER_KEYS.has(key) && (value.includes('/') || value === '.' || value === '..')) {
    throw new ConfigError(`${key}: must be a single folder name, without '/'`);
  }
  if (key === 'scope' && value !== 'para' && value !== 'vault') {
    throw new ConfigError(`scope: must be one of ${SCOPES.join(', ')}`);
  }
  if (DICTIONARY_PATHS.has(key) && value.endsWith('/')) {
    throw new ConfigError(`${key}: must name a file, without a trailing '/'`);
  }
  if (WORKFLOW_PATHS.has(key) || DICTIONARY_PATHS.has(key)) {
    const parts = value.split('/').filter(part => part !== '' && part !== '.');
    if (isAbsolute(value) || value.startsWith('/') || parts.includes('..') || parts.length === 0) {
      throw new ConfigError(`${key}: must be a vault-relative path without '..'`);
    }
  }
  return value;
}

function loadConfig(raw: unknown, defaults: VaultConfig): VaultConfig {
  if (!isRecord(raw)) {
    throw new ConfigError('must be a JSON object');
  }
  if (Object.hasOwn(raw, 'kind') && raw.kind !== 'vault') {
    throw new ConfigError('kind: must be "vault"');
  }

  const unknown = Object.keys(raw)
    .filter(key => key !== 'kind' && !CONFIG_KEYS.has(key))
    .sort();
  if (unknown.length > 0) {
    throw new ConfigError(`unknown keys: ${unknown.join(', ')}`);
  }

  const settings: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (key === 'kind') {
      continue;
    }
    settings[key] = validateSetting(key, value);
  }
  return { ...defaults, ...settings };
}

/** Read and validate the vault config at `root`, merged over its layout defaults. */
export function readVaultConfig(root: string): VaultConfig {
  const layout = vaultLayout(root);
  const folder = layout === 'tow' ? 'tow' : layout === 'dot' ? '.tow' : null;
  let relPath: string;
  let defaults: VaultConfig;
  if (folder !== null) {
    relPath = `${folder}/config.json`;
    defaults = layout === 'tow' ? TOW_DEFAULTS : DOT_DEFAULTS;
  } else if (layout === 'legacy') {
    relPath = 'tow.json';
    defaults = DEFAULTS;
    if (!existsSync(join(root, relPath))) {
      return { ...DEFAULTS };
    }
  } else {
    return { ...DEFAULTS };
  }

  try {
    const raw: unknown = JSON.parse(readUtf8(join(root, relPath)));
    return loadConfig(raw, defaults);
  } catch (error) {
    if (error instanceof ConfigError) {
      throw new ConfigError(`${relPath}: ${error.message}`, { cause: error });
    }
    throw new ConfigError(`${relPath}: ${errorMessage(error)}`, { cause: error });
  }
}

/** Return sorted `scan` exclude globs that limit note discovery to the vault's configured scope. */
export function vaultExcludes(root: string, config: VaultConfig): string[] {
  // ponytail: names are passed as globs, so a folder name containing * ? [ may match differently.
  // If a vault needs that, ask for an escaping rule in the CLI contract.
  const excluded = isDir(join(root, 'tow')) ? ['tow'] : [];
  if (config.scope === 'vault') {
    const outside = extname(config.categoryDictionary) === '.md' ? [config.categoryDictionary] : [];
    return [...excluded, ...outside]
      .filter(entry => entry === 'tow' || existsSync(join(root, entry)))
      .sort();
  }

  const keep = new Set(PARA.map(key => config[key]));
  const outside = new Set<string>(excluded);
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    if (entry.name.startsWith('.') || keep.has(entry.name) || entry.name === 'tow') {
      continue;
    }
    if (
      entry.isDirectory() ||
      (entry.isSymbolicLink() && isDir(join(root, entry.name))) ||
      extname(entry.name) === '.md'
    ) {
      outside.add(entry.name);
    }
  }
  return [...outside].sort();
}

function upward(start: string, home: string): string[] {
  const ancestors: string[] = [];
  let current = resolvePath(start);
  const homeRoot = resolvePath(home);
  const underHome = isRelativeTo(current, homeRoot);
  while (!(underHome && current === homeRoot)) {
    ancestors.push(current);
    const parent = dirname(current);
    if (parent === current) {
      break;
    }
    current = parent;
  }
  return ancestors;
}

function expandUser(value: string, home: string): string {
  if (value === '~') {
    return home;
  }
  if (value.startsWith('~/') || (sep !== '/' && value.startsWith(`~${sep}`))) {
    return join(home, value.slice(2));
  }
  return value;
}

function configuredVault(
  value: string,
  cwd: string,
  source: ConnectedVault['source'],
  home: string,
): ConnectedVault {
  const expanded = expandUser(value, home);
  const candidate = isAbsolute(expanded) ? expanded : resolve(cwd, expanded);
  const root = resolvePath(candidate);
  if (!isDir(root)) {
    throw new ConfigError(`configured vault does not exist or is not a directory: ${root}`);
  }
  return { root, source };
}

function readUserConfig(home: string): string | null {
  const configPath = join(home, '.tow', 'config.json');
  let text: string;
  try {
    text = readUtf8(configPath);
  } catch (error) {
    if (isErrno(error, 'ENOENT')) {
      return null;
    }
    throw new ConfigError(`invalid user config ${configPath}: ${errorMessage(error)}`, { cause: error });
  }

  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (error) {
    throw new ConfigError(`invalid user config ${configPath}: ${errorMessage(error)}`, { cause: error });
  }

  if (!isRecord(raw)) {
    throw new ConfigError(`invalid user config ${configPath}: expected {"kind": "user", "vault": <absolute path>}`);
  }
  const keys = Object.keys(raw);
  const vault = raw.vault;
  if (
    keys.length !== 2 ||
    !Object.hasOwn(raw, 'kind') ||
    !Object.hasOwn(raw, 'vault') ||
    raw.kind !== 'user' ||
    typeof vault !== 'string' ||
    !isAbsolute(vault)
  ) {
    throw new ConfigError(`invalid user config ${configPath}: expected {"kind": "user", "vault": <absolute path>}`);
  }
  return vault;
}

/**
 * Resolve the connected TOW vault from `cwd` ancestors (excluding `home` itself), then `TOW_VAULT`,
 * then `<home>/.tow/config.json`. Returns `null` when nothing is configured.
 */
export function findVault(
  cwd: string,
  env: Readonly<Record<string, string | undefined>>,
  home: string,
): ConnectedVault | null {
  for (const folder of upward(cwd, home)) {
    if (vaultLayout(folder) !== 'plain') {
      return configuredVault(folder, cwd, 'ancestor', home);
    }
  }
  const envVault = env.TOW_VAULT;
  if (envVault) {
    return configuredVault(envVault, cwd, 'TOW_VAULT', home);
  }
  const userVault = readUserConfig(home);
  if (userVault !== null) {
    return configuredVault(userVault, cwd, 'user', home);
  }
  return null;
}
