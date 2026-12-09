# AGENTS.md

## Layers and boundaries

- `src/extension.ts`: VS Code integration (`vscode` imports allowed only here and in `tests/smoke/`).
- `src/host/*` and `src/messages.ts`: pure Node / shared message types (`vscode` forbidden).
- `src/webview/*`: browser sandbox (`vscode`, `tag-ontology/vault`, Node built-ins, and `src/host/*` forbidden; type-only imports from `src/messages.ts` are allowed).
- `npm run lint` enforces these boundaries.

## Core dependency (`tag-ontology`)

- The extension depends on an exact published version of `tag-ontology`.
- To test unreleased core changes locally: build `../tag-ontology` first, run `npm link ../tag-ontology`, and restore with `npm ci` before committing. Never commit a `package.json` or `package-lock.json` that points to a link.

## Verification

```sh
npm run lint
npm test
npm run build
npm run check:package
npm run test:host
```

## Git and releases

- Follow Git Flow (`dev` for development, Conventional Commits 1.0.0, merge commits).
- Do not push, open PRs, merge, tag, or publish without explicit user approval.
