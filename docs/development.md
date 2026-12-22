# Development Guide

This guide covers building, testing, and debugging **Tag Ontology for VS Code** from source. For PR conventions and the release checklist, see [CONTRIBUTING.md](../CONTRIBUTING.md).

## Prerequisites

- **Node.js:** `22.18.0` or later (tests use native TypeScript type stripping)
- **npm:** `10` or later

## Setup & Build

```sh
git clone https://github.com/tag-ontology/vscode-tag-ontology.git
cd vscode-tag-ontology
npm ci
npm run build
```

## Architecture & Layer Boundaries

Source code follows strict one-way layers enforced by `npm run lint`:

```text
src/extension.ts (VS Code API) → src/host/* (pure Node) → tag-ontology / tag-ontology/vault
src/webview/* (browser sandbox, imports types from src/messages.ts only)
```

- `src/host/*` and `src/messages.ts` must not import `vscode`, keeping host logic unit-testable without launching VS Code.
- `src/webview/*` must not import `vscode`, `tag-ontology/vault`, Node built-ins, or `src/host/*`.
- Heavy `@tag-ontology/ui` graph renderers (`graph3d`, `mindmap`, `explorer`) are code-split by `esbuild.config.mjs` and loaded lazily on demand.
- Under the webview's strict Content Security Policy (CSP), `esbuild.config.mjs` strips runtime `styleInject` calls from third-party graph dependencies so no inline `<style>` tags are injected at runtime.

## Verification Commands

```sh
npm run lint            # ESLint + layer boundary checks (0 errors)
npm test                # Pure Node host unit tests
npm run build           # Typecheck + host, webview, and smoke bundles
npm run check:package   # Verify vsce package file list & size
npm run test:host       # VS Code host smoke tests via @vscode/test-electron
npm run package         # Produce tag-ontology-X.Y.Z.vsix locally
```

On Linux/CI without a display server, run host smoke tests under `xvfb-run -a npm run test:host`.

## Testing Unreleased Core / UI Changes

Changes to dictionary rules, view models, or graph renderers belong in [`tag-ontology`](https://github.com/tag-ontology/tag-ontology) first. To test an unreleased sibling checkout locally before publishing:

```sh
npm --prefix ../tag-ontology run build
npm link ../tag-ontology/packages/tag-ontology ../tag-ontology/packages/ui --no-save
npm run build && npm test
```

Return to the pinned published versions before committing (never commit a `package-lock.json` pointing at a local link):

```sh
npm ci
```
