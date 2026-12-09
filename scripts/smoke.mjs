import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runTests } from '@vscode/test-electron';

const root = fileURLToPath(new URL('..', import.meta.url));
// A temporary HOME keeps the developer's ~/.tow/config.json (a connected vault) out of the result.
const tempHome = mkdtempSync(join(tmpdir(), 'tow-home-'));

try {
  await runTests({
    version: process.env.VSCODE_VERSION ?? 'stable',
    extensionDevelopmentPath: root,
    extensionTestsPath: join(root, 'dist/test/smoke.cjs'),
    launchArgs: [
      join(root, 'tests/fixtures/smoke-project'),
      '--disable-extensions',
      // On macOS, the temporary HOME has no keychain; pass Chromium's mock-keychain switch without leaking platform flags to Linux CI.
      ...(process.platform === 'darwin' ? ['--use-mock-keychain'] : []),
    ],
    extensionTestsEnv: { HOME: tempHome, TOW_VAULT: join(root, 'tests/fixtures/smoke-vault') },
  });
} finally {
  rmSync(tempHome, { recursive: true, force: true });
}
