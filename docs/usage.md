# Usage & Workflows Guide

This guide walks through daily workflows in **Tag Ontology for VS Code**: organizing project documentation without touching source files, browsing a connected Obsidian vault, and exploring concept hierarchies across six interactive graph modes.

For installation steps see [Installation](installation.md); for the full list of commands and settings see [Reference](reference.md).

## 1. Setting Up a Project Dictionary

Tag Ontology discovers dictionaries automatically in the following order:

1. `tow/tag-dictionary.json` (recommended for Obsidian vaults)
2. `.tow/tag-dictionary.json` (recommended for code repositories)
3. `Tag-Dictionary.json` (legacy compatibility)

If your workspace does not have a dictionary yet:

1. Click the **Tag Ontology** icon in the Activity Bar.
2. Click **Create empty dictionary** (or run **`Tag Ontology: Set Up Project`** to initialize `.tow/` project metadata without modifying tracked Git files).
3. Add concepts in the sidebar—your Markdown files remain untouched.

## 2. Sidebar Dictionary & Safe Editing

The Activity Bar sidebar lets you browse and govern your controlled vocabulary without hand-editing JSON:

- **Search by tag or alias:** Type part of a canonical tag name or alias to jump straight to it.
- **Inspect relationships:** View a tag's description, aliases, facet, parents (`broader`), children, related tags, and direct/rolled-up tagged documents.
- **Add, edit, or delete tags:** Edit relationships and metadata in the form and press **Save**. Before writing, the extension checks the file hash to prevent overwriting external edits (for example, edits made by Obsidian or the CLI).
- **Dictionary check:** Identify unregistered tags used in documents, unused dictionary entries, alias usages, and redundant ancestors.

## 3. Working with a Connected Obsidian Vault

When a personal vault is configured via `~/.tow/config.json` or the `TOW_VAULT` environment variable (the same connection used by [TOW](https://github.com/tag-ontology/tag-ontology-wiki)):

- Browse your Obsidian vault's tag hierarchy and tagged notes **read-only** directly from the VS Code sidebar.
- **Import concepts** from the connected vault into your project's `.tow/tag-dictionary.json`—including their ancestor (`broader`) chain—so project docs and personal notes share one consistent vocabulary.

## 4. Six Interactive Graph Modes

Run **`Tag Ontology: Open Graph`** (or click the graph button in the sidebar) to open the `@tag-ontology/ui` graph panel. Heavy views (Mind map, 3D, Ontology Explorer) are code-split and lazy-loaded only when opened so the 2D view launches immediately.

| Mode | Best for |
| --- | --- |
| **Force** | Seeing the full tag hierarchy alongside tagged Markdown documents |
| **Vertical tree / Horizontal tree** | Clean top-down or left-to-right taxonomy overview |
| **Mind map** | Exploring one branch outward from a chosen starting tag |
| **3D (beta)** | Navigating large, dense hierarchies in WebGL 3D space |
| **Ontology explorer (beta)** | Progressive card-based exploration of parents, children, related tags, and notes |

### Shared Graph Settings Panel (`⚙`)

2D, tree, and 3D modes share one 3-section gear panel:

- **Filters:** Filter by query (`path:`, `file:`, `tag:`, `-` negation), orphans, or existing files.
- **Display:** Arrows, text fade threshold, node size, link thickness, tag size mode & basis, focus mode (6 scopes), and label size.
- **Forces:** Drag tension, center force, repel force, link force, and link distance.
- **Resets:** Use the `↺` button on **Display** or **Forces** to reset a single section, or the top-right `↺` to reset all defaults.

## 5. Depth Colors & Focus Modes

- **Color modes (`tagOntology.colors.mode`):** Choose `default`, `single`, or `depth` (colors each tag by its longest root-to-tag hierarchy depth).
- **Custom palettes:** Use the **Depth Color Palette** commands (or settings) to switch built-in presets, edit per-level `#rrggbb` colors, and save named palettes.
- **Focus modes (`tagOntology.focusMode`):** Highlight only the selected tag's neighbors, direct notes, or full descendant branch while dimming unrelated nodes.
