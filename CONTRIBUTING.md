# Contributing to Tag Ontology for VS Code

Thank you for helping with `vscode-tag-ontology`, the VS Code extension for [Tag Ontology](https://github.com/tag-ontology/tag-ontology).

Report extension bugs and feature requests in [issues](https://github.com/tag-ontology/vscode-tag-ontology/issues). Changes to the dictionary rules, core library, or CLI belong in [`tag-ontology`](https://github.com/tag-ontology/tag-ontology).

## Development setup

Requires Node.js 22.18.0 or later (tests use native TypeScript type stripping) and npm 10 or later.

```sh
git clone https://github.com/tag-ontology/vscode-tag-ontology.git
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

To test an unreleased `tag-ontology` or `@tag-ontology/ui` change locally before it is published, build the core checkout first and link both packages, then run `npm ci` to return to the pinned version (never commit a `package.json` or `package-lock.json` pointing to a link):

```sh
npm --prefix ../tag-ontology run build
npm link ../tag-ontology/packages/tag-ontology ../tag-ontology/packages/ui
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

Contributions are licensed under the [Apache License 2.0](LICENSE).

## Releasing

Releases ship in repository order: publish `tag-ontology` first, then update this extension to depend on the exact `X.Y.Z` release before tagging `X.Y.Z`.

### Release checklist

1. Pin the released core version in `package.json` (`"tag-ontology": "<X.Y.Z>"`) and run `npm ci` / refresh `package-lock.json`.
2. Set `package.json` `"version"` to `"X.Y.Z"`, move entries under `## Unreleased` in [`CHANGELOG.md`](CHANGELOG.md) into a `## X.Y.Z` heading, and verify locally:
   ```sh
   node scripts/check-release.mjs --tag X.Y.Z
   npm run lint && npm test && npm run check:package
   npm run package
   ```
3. To test the packaged VSIX locally, run `code --install-extension tag-ontology-X.Y.Z.vsix` (remove any generated `.vsix` file before committing).
4. Merge the release PR into `main`, then push a plain version tag `X.Y.Z` (with explicit approval).

### Automated publishing

Pushing tag `X.Y.Z` triggers [`.github/workflows/release.yml`](.github/workflows/release.yml):

- Runs `scripts/check-release.mjs`, `npm run lint`, `npm test`, `npm run check:package`, and VS Code smoke tests (`1.90.0` and `stable`).
- Builds `tag-ontology-X.Y.Z.vsix` once (`vsce package --no-dependencies`), attaches SLSA build provenance, and creates a draft GitHub Release.
- Publishes that same `.vsix` to Visual Studio Marketplace (Trusted Publishing: `vsce publish --oidc`; on marketplace.visualstudio.com/manage, add a Trusted Publishing policy to the publisher for owner `tag-ontology`, repository `vscode-tag-ontology`, workflow `release.yml`, no environment. Azure DevOps PATs were retired on 2026-12-01) and Open VSX (`OVSX_PAT` repository secret, or Open VSX OIDC Trusted Publishing when `OVSX_PAT` is unset).
