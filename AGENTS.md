# AGENTS.md

## Layers and boundaries

- `src/extension.ts`: VS Code integration (`vscode` imports allowed only here and in `tests/smoke/`).
- `src/host/*` and `src/messages.ts`: pure Node / shared message types (`vscode` forbidden).
- `src/webview/*`: browser sandbox (`vscode`, `tag-ontology/vault`, Node built-ins, and `src/host/*` forbidden; type-only imports from `src/messages.ts` are allowed).
- `npm run lint` enforces these boundaries.

## Core dependency (`tag-ontology`)

- The extension depends on exact published versions of `tag-ontology` and `@tag-ontology/ui` (the graph views), both from the `tag-ontology` repository.
- To test unreleased core changes locally: build `../tag-ontology` first, run `npm link ../tag-ontology/packages/tag-ontology ../tag-ontology/packages/ui`, and restore with `npm ci` before committing. Never commit a `package.json` or `package-lock.json` that points to a link.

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
- Pushing branches, opening PRs, and merging into `dev` need no approval once the checks pass. Merging into `main`, tagging, and publishing need explicit user approval right before they happen.
