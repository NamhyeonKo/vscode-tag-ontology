# Contributing to Tag Ontology for VS Code

Thank you for helping with `vscode-tag-ontology`, the VS Code extension for [Tag Ontology](https://github.com/NamhyeonKo/tag-ontology).

Report extension bugs and feature requests in [issues](https://github.com/NamhyeonKo/vscode-tag-ontology/issues). Changes to the dictionary rules, core library, or CLI belong in [`tag-ontology`](https://github.com/NamhyeonKo/tag-ontology).

## Development setup

Requires Node.js 22.18.0 or later (tests use native TypeScript type stripping) and npm 10 or later.

```sh
git clone https://github.com/NamhyeonKo/vscode-tag-ontology.git
cd vscode-tag-ontology
npm ci
npm run build
```

The source follows strict one-way layers:

```text
src/extension.ts (VS Code API) → src/host/* (pure Node) → tag-ontology / tag-ontology/vault
src/webview/* (browser sandbox, imports types from src/messages.ts only)
```

- `src/host/*` and `src/messages.ts` must not import `vscode`, keeping host logic testable without launching VS Code.
- `src/webview/*` must not import `vscode`, `tag-ontology/vault`, Node built-ins, or `src/host/*`.
- `npm run lint` enforces these layer boundaries.

To test an unreleased `tag-ontology` change locally before it is published, build the core checkout first and link it, then run `npm ci` to return to the pinned version (never commit a `package.json` or `package-lock.json` pointing to a link):

```sh
npm --prefix ../tag-ontology run build
npm link ../tag-ontology
# ... verify ...
npm ci
```

## Checks

Run these before opening a pull request. CI runs `check` on Node 22.18.0 and 24, and `smoke` on VS Code 1.90.0 and stable:

```sh
npm run lint            # 0 errors
npm test                # host unit tests
npm run build           # typecheck + host, webview, and smoke bundles
npm run check:package   # build + verify vsce package file list
npm run test:host       # run smoke tests in VS Code via @vscode/test-electron
```

## Pull requests

1. Branch from `dev` and target `dev`. `main` holds released versions.
2. Keep each pull request to one change.
3. Write commit messages and pull request titles in [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/).
4. Add a line under `## Unreleased` in [`CHANGELOG.md`](CHANGELOG.md).

Contributions are licensed under the [MIT License](LICENSE).

## Releasing

To be documented in the distribution plan.
