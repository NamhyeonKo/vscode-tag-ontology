# Changelog

## Unreleased

## 0.3.1 — 2026-12-24

Built on `tag-ontology` `0.7.1` and `@tag-ontology/ui` `0.1.5`. Requires VS Code `1.90.0+`.

### Fixed

- **Graph center force:** The 2D and 3D sliders use the same nonlinear response and default center force as Obsidian’s built-in Graph view.

[Full changelog](https://github.com/tag-ontology/vscode-tag-ontology/compare/0.3.0...0.3.1)

## 0.3.0 — 2026-12-20

Adds opt-in note tag rewriting on rename, polished Dictionary check quick actions, 3D drag focus parity, and switches the license to Apache-2.0. Built on `tag-ontology` `0.7.0` and `@tag-ontology/ui` `0.1.4`. Requires VS Code `1.90.0+`.

### Added

- **Opt-in note tag rewriting on rename:** When renaming a tag used by project notes in the sidebar, an opt-in checkbox (off by default) lets you also update matching YAML frontmatter `tags` and body inline `#tag` tokens across those notes while preserving comments, code blocks, math, links, HTML, BOM, and line endings.
- **Dictionary check quick actions & tag pills:** Separated the four check sections with clear collapsible headers, rendered tag names as styled `.tag` pills, added an inline `+` button to add unregistered tags directly to the dictionary, and added a confirmed inline replace action for alias spellings (hidden automatically on read-only connected vaults).

### Changed & Performance

- **License:** Switched **Tag Ontology** for VS Code from MIT to **Apache-2.0** with a `NOTICE` file bundled in the `.vsix`.

### Fixed

- **3D drag focus preservation:** Dragging a node in 3D graph now keeps its focus highlight and dimmed background locked until release, matching 2D graph behavior.

[Full changelog](https://github.com/tag-ontology/vscode-tag-ontology/compare/0.2.1...0.3.0)

## 0.2.1 — 2026-12-20

Built on `tag-ontology` `0.6.1` and `@tag-ontology/ui` `0.1.3`. Requires VS Code `1.90.0+`.

### Fixed

- **Light & custom theme backgrounds:** Resolved arbitrary CSS theme colors (`#fff`, `white`, `hsl(... calc(...))`, `oklch()`, `color-mix()`, `light-dark()`) via browser-computed fallback and added `.vscode-light` fallback palettes across 2D, 3D, and Explorer views.
- **3D zoomed-out focus labels:** Restricted forced zoomed-out labels in 3D view to the active focused/hovered node, matching 2D behavior so distant neighbors obey the text fade threshold.
- **2D focus draw order:** Reordered 2D rendering so unfocused (faded) nodes draw behind highlighted edges while focused/center nodes draw on top.

[Full changelog](https://github.com/tag-ontology/vscode-tag-ontology/compare/0.2.0...0.2.1)

## 0.2.0 — 2026-12-18

Migrates all graph views onto the shared `@tag-ontology/ui` engine and code-splits secondary modes for faster 2D startup. Built on `tag-ontology` `0.6.0` and `@tag-ontology/ui` `0.1.2`. Requires VS Code `1.90.0+`.

### Added

- **Shared `@tag-ontology/ui` graph engine:** Unified 2D, Mind map, 3D, Ontology explorer, depth legend, and the 3-section gear settings panel—adding collision-aware 2D physics, sharper zoom-faded labels, live slider value readouts, and compact `↺` section-header reset icons on **Display** and **Forces**.

### Changed & Performance

- **Lazy-loaded secondary graph modes:** Code-split 3D, Mind map, and Ontology explorer into on-demand bundles so the default 2D graph opens with a ~198 KB entry bundle instead of 1.7 MB upfront under the same strict CSP.
- **Documentation & branding:** Refreshed the extension icon (`media/icon.png`), aligned `README.md` with the ecosystem philosophy, and split the detailed commands/settings reference into `docs/reference.md`.

[Full changelog](https://github.com/tag-ontology/vscode-tag-ontology/compare/0.1.4...0.2.0)

## 0.1.4 — 2026-12-14

- Floated the sidebar **Open Graph** button as a bottom-center outline pill that hides while a graph tab or tag form is open, and opens the last active graph mode directly without an extra focus redraw.
- Cached 2D graph node colors per highlight/theme change and skipped 3D instance color re-upload during position-only drag and simulation frames.

## 0.1.3 — 2026-12-14

- Added a centered **Open Graph** footer button in the sidebar so the graph can be opened with one click.
- Added the unified Tag Ontology ecosystem icon (`media/icon.png`) for Visual Studio Marketplace and Open VSX, and polished `README.md` with store badges, install links, and updated settings/commands reference.

## 0.1.2 — 2026-12-14

- Built on `tag-ontology` 0.5.0: added tag node sizing modes (`visible`, `cumulative`, `expanded`), sizing basis (`tag`, `link`, `tag+link`), note link-scaling toggle (`noteLinkSize`), and unified 6-option Focus mode (`focusMode`) across 2D, 3D, Mind map, graph Display controls, and VS Code settings in all 11 languages.
- Fixed Focus edge highlighting for unfocused links touching the focused tag and prevented collapsed direct-note rollup leaks; added 3D behind-camera label culling and zero-allocation shape checks.

## 0.1.1 — 2026-12-09

- No TOW needed to start: a folder without a dictionary shows Create empty dictionary, as in the Obsidian plugin, and the button sets up `.tow/` (config, documents and dictionary, kept out of Git) as `tow project init` does in local mode; a folder already set up gets only the dictionary. An empty dictionary offers Add the first tag, Review tags found in notes and Import tags from the vault. The "Not a TOW project yet" notice and its Set up project button are gone; the Set Up Project command remains.

- Use the shared empty dictionary guide from `tag-ontology` 0.4.1 in all 11 supported languages.

## 0.1.0 — 2026-12-09

First release, built on `tag-ontology` 0.4.0.

- Extension skeleton: project/vault dictionary discovery, document collection, save and import pipeline, Reload / Set Up Project / Create Dictionary commands.
- Sidebar dictionary panel: search, home (root and all tags), tag details with back/forward history, edit form (add, edit, rename, delete preview, conflict detection), dictionary check. Settings for language, kebab-case names, colors and tag list style; UI in 11 languages. Open project documents; switch to a connected vault, open its notes read-only and import concepts into the project.
- Depth color palettes: choose, resize, set a level's color, save and delete palettes (settings `colors.levelColors`, `colors.savedPalettes` and commands).
- 2D graph panel (`Tag Ontology: Open Graph`): Force, Vertical tree, and Horizontal tree layouts; toolbar (Notes, Related, Check, Collapse/Expand all, Fit, Re-center), depth color legend, gear controls (Filters, Display, Forces), focus and tree view settings, `workspaceState` persistence, and bidirectional sidebar sync.
- Mind map & Ontology explorer (beta): added Mind map branch view (`minZoom` fit/anchor, start screen, right-click open in new tab) and card-based Ontology explorer (`Tag Ontology: Open Ontology Explorer`, `views.explorer`, context menus, SVG tag/note/group cards, and sidebar note/group views).
- 3D graph (beta): added Three.js / WebGL 3D force-directed graph mode (`Tag Ontology: Open 3D graph`, `views.graph3d`, instanced spheres and arrows, thick cylinder links, perspective-scaled `SpriteText` labels, depth fog, drag-tension spring-back, and camera flight).
- Distribution & packaging: added GitHub Actions release workflow (Visual Studio Marketplace via `vsce` with Trusted Publishing (OIDC), Open VSX via `ovsx` with PAT or Trusted Publishing, SLSA VSIX provenance attestation, draft GitHub Release), `scripts/check-release.mjs`, bundled third-party license notices (`scripts/notices.mjs`), Marketplace metadata, and release documentation.
