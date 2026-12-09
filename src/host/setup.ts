import { spawnSync } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { createDictionary } from './dictionary.ts';
import { ConfigError, DEFAULT_EXCLUDE } from './project.ts';
import { errorMessage, isErrno, isRelativeTo, readUtf8, resolvePath, vaultLayout } from './vault.ts';

const GITIGNORE_LOCAL =
  '# Created by TOW: keeps .tow/ out of Git (local mode).\n' +
  '# To commit .tow/ (shared mode), replace the line below with: documents.local.json\n' +
  '*\n';

interface GitResult {
  status: number | null;
  stdout: string;
  stderr: string;
}

function relativePosix(from: string, to: string): string {
  return relative(from, to).split(sep).join('/');
}

function pathExistsOrSymlink(path: string): boolean {
  try {
    return lstatSync(path, { throwIfNoEntry: false }) !== undefined;
  } catch (error) {
    if (isErrno(error, 'ENOTDIR')) {
      return false;
    }
    throw error;
  }
}

function runGit(cwd: string, ...args: string[]): GitResult | null {
  const result = spawnSync('git', ['-C', cwd, ...args], { encoding: 'utf8' });
  if (result.error) {
    return null;
  }
  return {
    status: result.status,
    stdout: result.stdout,
    stderr: result.stderr,
  };
}

function hasGitRoot(projectRoot: string): boolean {
  const result = runGit(projectRoot, 'rev-parse', '--show-toplevel');
  if (result !== null && result.status === 0 && result.stdout.trim() !== '') {
    return true;
  }
  let current = projectRoot;
  for (;;) {
    if (existsSync(join(current, '.git'))) {
      const cause =
        result === null
          ? 'git executable is unavailable'
          : result.stderr.trim() || `git rev-parse exited with status ${result.status ?? 'unknown'}`;
      throw new ConfigError(`Git failed for project ${projectRoot} (${cause}); repair Git access before continuing`);
    }
    const parent = dirname(current);
    if (parent === current) {
      return false;
    }
    current = parent;
  }
}

function gitFiles(cwd: string, ...args: string[]): string[] {
  const result = runGit(cwd, ...args);
  if (result === null) {
    throw new ConfigError("Git executable is unavailable; can't determine project file Git status");
  }
  if (result.status !== 0) {
    const cause = result.stderr.trim() || `git exited with status ${result.status ?? 'unknown'}`;
    throw new ConfigError(`Git failed while determining project file status: ${cause}`);
  }
  return result.stdout.split('\0').filter(Boolean);
}

function readVaultManual(vault: string | null): string | null {
  if (vault === null) {
    return null;
  }
  const layout = vaultLayout(vault);
  const manualFolder = layout === 'tow' ? 'tow' : layout === 'dot' ? '.tow' : null;
  if (manualFolder === null) {
    return null;
  }
  const manualPath = join(vault, manualFolder, 'tags.md');
  try {
    return readUtf8(manualPath);
  } catch (error) {
    if (isErrno(error, 'ENOENT')) {
      return null;
    }
    throw new ConfigError(`can't read vault tag manual: ${errorMessage(error)}`, { cause: error });
  }
}

/**
 * Initialize local-mode `.tow/` metadata inside `root`, returning created absolute paths in TOW order.
 */
export function setUpProject(root: string, home: string, vault: string | null): string[] {
  const projectRoot = resolvePath(root);
  if (vaultLayout(projectRoot) !== 'plain') {
    throw new ConfigError(`project root is a vault; refusing project init: ${projectRoot}`);
  }
  if (projectRoot === resolvePath(home)) {
    throw new ConfigError('project root must not be the home directory');
  }

  const configText = `${JSON.stringify({ kind: 'project', exclude: [...DEFAULT_EXCLUDE] }, null, 2)}\n`;
  const manualText = readVaultManual(vault);
  const emptyJson = '{\n}\n';
  const outputs: Array<[string, string]> = [
    [join(projectRoot, '.tow', '.gitignore'), GITIGNORE_LOCAL],
    [join(projectRoot, '.tow', 'config.json'), configText],
    [join(projectRoot, '.tow', 'documents.json'), emptyJson],
    [join(projectRoot, '.tow', 'tag-dictionary.json'), emptyJson],
  ];
  if (manualText !== null) {
    outputs.push([join(projectRoot, '.tow', 'tags.md'), manualText]);
  }

  for (const [path] of outputs) {
    if (pathExistsOrSymlink(path)) {
      throw new ConfigError(`project init target already exists: ${relativePosix(projectRoot, path)}`);
    }
    if (!isRelativeTo(resolvePath(path), projectRoot)) {
      throw new ConfigError(`project init path must stay inside the project: ${path}`);
    }
  }

  const inGit = hasGitRoot(projectRoot);
  if (inGit) {
    for (const [path] of outputs) {
      const result = runGit(projectRoot, 'check-ignore', '-q', relativePosix(projectRoot, path));
      if (result === null) {
        throw new ConfigError("Git executable is unavailable; can't check project metadata ignores");
      }
      if (result.status !== 0 && result.status !== 1) {
        const cause = result.stderr.trim() || `git exited with status ${result.status ?? 'unknown'}`;
        throw new ConfigError(`Git failed while checking project metadata ignores: ${cause}`);
      }
    }
    const tracked = gitFiles(projectRoot, '-c', 'core.quotepath=false', 'ls-files', '-z', '.tow');
    if (tracked.length > 0) {
      throw new ConfigError('local mode is unavailable while .tow contains tracked files');
    }
  }

  const created: string[] = [];
  const rollback = (): void => {
    for (const path of [...created].reverse()) {
      try {
        unlinkSync(path);
      } catch {
        // Best-effort cleanup of files written before failure.
      }
    }
    try {
      rmdirSync(join(projectRoot, '.tow'));
    } catch {
      // Leave .tow intact if it did not exist or still holds pre-existing files.
    }
  };

  try {
    for (const [path, text] of outputs) {
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, text, { encoding: 'utf8', flag: 'wx' });
      created.push(path);
    }
  } catch (error) {
    rollback();
    throw error;
  }

  if (inGit) {
    const verify = runGit(projectRoot, 'check-ignore', '-q', '.tow/config.json');
    if (verify === null || verify.status !== 0) {
      rollback();
      throw new ConfigError('.tow/.gitignore verification failed for .tow/config.json');
    }
  }

  return created;
}

/**
 * Make the project dictionary `file` exist before its first write, so editing needs no setup step.
 * A folder without `.tow/config.json` gets the local-mode setup above; when that is refused
 * (tracked `.tow/`, a file in the way, broken Git) or the folder is configured, only the dictionary is created.
 * Returns what was created, or `null` when the file already exists.
 */
export function ensureDictionary(root: string, home: string, vault: string | null, file: string): 'project' | 'dictionary' | null {
  if (existsSync(file)) {
    return null;
  }
  let made: 'project' | 'dictionary' = 'dictionary';
  if (!existsSync(join(root, '.tow', 'config.json'))) {
    try {
      setUpProject(root, home, vault);
      made = 'project';
    } catch (error) {
      if (!(error instanceof ConfigError)) {
        throw error;
      }
    }
  }
  try {
    createDictionary(file);
  } catch (error) {
    if (!isErrno(error, 'EEXIST')) {
      throw error;
    }
    return made === 'project' ? made : null;
  }
  return made;
}
