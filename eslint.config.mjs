import { defineConfig } from 'eslint/config';
import tseslint from 'typescript-eslint';
import { builtinModules } from 'node:module';

const nodeBuiltins = [...new Set(builtinModules.flatMap(name => (name.startsWith('node:') ? [name] : [name, `node:${name}`])))];

export default defineConfig([
  { ignores: ['dist/', '.vscode-test/', 'node_modules/', '.npm-cache/', 'scripts/', '*.mjs'] },
  {
    files: ['**/*.ts'],
    extends: tseslint.configs.strictTypeChecked,
    languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } },
    rules: {
      // Map/Record lookups are checked by the caller; dictionary edits deliberately delete dynamic keys.
      '@typescript-eslint/no-non-null-assertion': 'off',
      '@typescript-eslint/no-dynamic-delete': 'off',
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
    },
  },
  {
    files: ['tests/**/*.ts'],
    rules: {
      // node:test owns registered tests and reports their failures without awaiting each registration.
      '@typescript-eslint/no-floating-promises': ['error', { allowForKnownSafeCalls: [{ from: 'package', package: 'node', name: 'test' }] }],
    },
  },
  // host stays testable without VS Code: only src/extension.ts talks to the editor.
  {
    files: ['src/host/**/*.ts', 'src/messages.ts'],
    rules: { 'no-restricted-imports': ['error', { paths: ['vscode'] }] },
  },
  // The webview runs in a browser sandbox: no Node, no editor API, no host code (type-only imports of messages.ts are fine).
  // src/i18n.ts is bundled into both the host and the webview, so it follows the stricter list.
  {
    files: ['src/webview/**/*.ts', 'src/i18n.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: ['vscode', 'tag-ontology/vault', ...nodeBuiltins],
          patterns: ['**/host', '**/host/**'],
        },
      ],
      // The CSP allows no inline styles, and the webview builds DOM nodes instead of parsing HTML.
      'no-restricted-syntax': [
        'error',
        {
          selector: 'AssignmentExpression > MemberExpression.left[property.name=/^(innerHTML|outerHTML)$/]',
          message: 'Build DOM nodes; the webview never parses HTML strings.',
        },
        {
          selector: 'CallExpression[callee.property.name=/^(insertAdjacentHTML|write|writeln)$/]',
          message: 'Build DOM nodes; the webview never parses HTML strings.',
        },
        {
          selector: "CallExpression[callee.property.name='setAttribute'][arguments.0.value='style']",
          message: 'The CSP blocks style attributes; use element.style.setProperty.',
        },
      ],
    },
  },
]);
