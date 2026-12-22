# Architecture

**Tag Ontology for VS Code** separates VS Code host APIs, pure Node.js domain logic, and the CSP-sandboxed browser webview into strict one-way layers enforced by ESLint.

## Process & Layer Diagram

```text
VS Code Extension Host (Node.js)
├── src/extension.ts          VS Code commands, Activity Bar, Webview panels, settings
│       │
│       ▼
├── src/host/*                Pure Node logic (zero `vscode` imports — unit-testable)
│       │                       • dictionary discovery & conflict-safe saving
│       │                       • project .tow/ scope & overlay merging
│       │                       • connected vault detection & concept import
│       ▼
└── tag-ontology (+ /vault)   Pinned core library & filesystem scanner

        ▲  typed JSON messages (src/messages.ts)  ▼

Webview Sandbox (Browser, strict CSP)
├── src/webview/*             Sidebar UI + graph container (no Node / vscode imports)
│       │
│       ▼
└── @tag-ontology/ui          Shared Canvas 2D, Tree, Mind map, 3D WebGL, Explorer, Controls
    └── tag-ontology/view     Shared layout, focus, sizing, depth palette, 11-lang i18n
```

## Key Design Decisions

1. **Zero `vscode` imports in `src/host/*`:** All dictionary discovery, hash-based conflict merging, `.tow/` overlay resolution, and vault concept import logic live in pure Node modules so they run in ~1 second under `node --test` without launching VS Code.
2. **Strict Webview CSP:** Webviews forbid inline `<style>` injection and `eval`/`new Function`. `esbuild.config.mjs` strips runtime `styleInject` calls from bundled graph libraries (`force-graph`, `cytoscape`) and ships static CSS variables instead.
3. **Code-Split Lazy Graph Views:** `esbuild.config.mjs` splits `graph3d`, `mindmap`, and `explorer` into separate chunks loaded on demand when the user selects those tabs, keeping initial webview load lightweight.
4. **Shared Core Parity:** Because both VS Code and Obsidian depend on exact published versions of `tag-ontology` and `@tag-ontology/ui`, tag validation, descendant roll-ups, depth colors, focus modes, and 11-language translations behave identically in both editors.

For local builds, checks, and linking unreleased core changes, see [Development](development.md).
