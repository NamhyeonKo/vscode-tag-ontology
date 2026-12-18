<p align="center">
  <img src="media/icon.png" alt="Tag Ontology" width="128" height="128">
</p>

<h1 align="center">Tag Ontology for VS Code</h1>

[![Visual Studio Marketplace Version](https://img.shields.io/visual-studio-marketplace/v/namhyeonko.tag-ontology?label=VS%20Marketplace&logo=visual-studio-code&color=007ACC)](https://marketplace.visualstudio.com/items?itemName=namhyeonko.tag-ontology)
[![Visual Studio Marketplace Installs](https://img.shields.io/visual-studio-marketplace/i/namhyeonko.tag-ontology?label=installs&color=007ACC)](https://marketplace.visualstudio.com/items?itemName=namhyeonko.tag-ontology)
[![Open VSX Version](https://img.shields.io/open-vsx/v/namhyeonko/tag-ontology?label=Open%20VSX&color=a60ee5)](https://open-vsx.org/extension/namhyeonko/tag-ontology)
[![Open VSX Downloads](https://img.shields.io/open-vsx/dt/namhyeonko/tag-ontology?label=Open%20VSX%20downloads&color=a60ee5)](https://open-vsx.org/extension/namhyeonko/tag-ontology)
[![CI](https://github.com/NamhyeonKo/vscode-tag-ontology/actions/workflows/ci.yml/badge.svg)](https://github.com/NamhyeonKo/vscode-tag-ontology/actions/workflows/ci.yml)
[![Latest Release](https://img.shields.io/github/v/release/NamhyeonKo/vscode-tag-ontology?logo=github)](https://github.com/NamhyeonKo/vscode-tag-ontology/releases/latest)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**Link your tags the way you link notes.**

Browse and edit a project's tag ontology dictionary (`.tow/tag-dictionary.json` or an Obsidian vault's `tow/tag-dictionary.json`), inspect Markdown document tags, and explore concept hierarchies across interactive 2D, tree, mind map, 3D, and card-based ontology graphs — right inside Visual Studio Code.

[Install](#installation) · [Quick Start](#quick-start) · [Features](#features) · [Graph Views](#graph-views) · [Settings](#settings) · [Commands](#commands) · [Ecosystem](#related-projects)

> [!TIP]
> **Using with AI agents?** Pair this extension with [TOW (`tag-ontology-wiki`)](https://github.com/NamhyeonKo/tag-ontology-wiki) to manage project dictionaries and document tags with AI agents. Everything shares the same [`tag-ontology`](https://github.com/NamhyeonKo/tag-ontology) core and [`@tag-ontology/ui`](https://www.npmjs.com/package/@tag-ontology/ui) graph engine as the Obsidian plugin.

---

## Installation

Install **`namhyeonko.tag-ontology`** from your editor's marketplace or download a `.vsix` package directly:

| Store / Editor | Link |
| --- | --- |
| **Visual Studio Code** (Visual Studio Marketplace) | [Install from VS Marketplace](https://marketplace.visualstudio.com/items?itemName=namhyeonko.tag-ontology) |
| **Cursor, Windsurf, VSCodium, Antigravity** (Open VSX) | [Install from Open VSX](https://open-vsx.org/extension/namhyeonko/tag-ontology) |
| **Manual `.vsix` Download** | [GitHub Releases](https://github.com/NamhyeonKo/vscode-tag-ontology/releases/latest) |

### Quick Install in VS Code

- **Quick Open** (`Ctrl+P` / `Cmd+P`):
  ```text
  ext install namhyeonko.tag-ontology
  ```
- **Command Line**:
  ```sh
  code --install-extension namhyeonko.tag-ontology
  ```
- **From a downloaded `.vsix`**:
  ```sh
  code --install-extension tag-ontology-<version>.vsix
  ```

Requires **VS Code 1.90.0** or later.

---

## Quick Start

1. Open any folder (a code project, docs repo, or an Obsidian vault) in VS Code.
2. Click the **Tag Ontology** icon in the Activity Bar to open the Dictionary sidebar.
3. If the folder does not have a dictionary yet, click **Create empty dictionary** — no prior TOW setup required.
   - In an unconfigured folder, it initializes local `.tow/` files (kept out of Git).
   - In an empty dictionary, you can **Add the first tag**, **Review tags found in notes**, or **Import tags from a connected vault**.
4. Click the graph button in the sidebar (or run **`Tag Ontology: Open Graph`**) to explore your tag hierarchy visually.

> Tag Ontology **never edits your Markdown notes**. All edits write only to the tag dictionary JSON file, with conflict detection so external changes are never silently overwritten.

---

## Features

- **Sidebar Dictionary Panel**: Search tags by name or alias, browse Root tags and All tags, inspect parent/child/related links and tagged documents, and step through visited tags with back/forward history.
- **Safe Editing & Dictionary Check**: Add, edit, rename, or delete tags with a deletion impact preview and external-edit conflict detection. Run the built-in **Dictionary check** to find unregistered tags, unused tags, alias/case mismatches, and redundant broader+narrower tags.
- **Connected Obsidian Vault**: Automatically detects your connected vault (`~/.tow/config.json` or `$TOW_VAULT`). Switch to the vault view in the sidebar to browse its dictionary, open vault notes read-only, and import concepts (with their broader chain) into your project dictionary.
- **Flexible Node Sizing & Focus Modes**:
  - Choose how tag node size responds when collapsing/expanding (`Visible links`, `Always include descendants`, or `Include descendants when expanded`) and which links count (`Tag links only`, `Note links only`, or `Tag and note links`).
  - Toggle link-based note sizing (`tagOntology.noteLinkSize`) to compare scaled vs. uniform note dots.
  - Pick from 6 unified **Focus modes** (`Off`, `Neighbor tags`, `Neighbor tags and direct notes`, `Descendant tags`, `Descendant tags and direct notes`, `Descendant tags and descendant notes`).
- **Hierarchy Depth Colors & Custom Palettes**: Color tags by single color or hierarchy depth across 2D, 3D, Explorer cards, and the sidebar. Customize level colors, switch built-in presets, and save named palettes from the graph legend or Command Palette.
- **11 Languages**: Follows VS Code's display language (`auto`) or switches manually across English, 한국어, 日本語, 简体中文, 繁體中文, Español, Français, Deutsch, Português (Brasil), Русский, and Italiano. *(Translations are machine-assisted and contributions from native speakers are welcome.)*

---

## Graph Views

Powered by the shared [`@tag-ontology/ui`](https://www.npmjs.com/package/@tag-ontology/ui) engine. 3D, Mind map, and Explorer bundles are code-split and lazy-loaded on demand so the default 2D graph opens fast. Switch between **6 interactive graph modes** from the graph toolbar (right-click any mode button to open it in a separate comparison tab):

| Mode | Best for |
| --- | --- |
| **Force** | Exploring the full tag hierarchy together with Markdown document links |
| **Vertical tree** | Top-down hierarchy overview (hides notes, springs dragged nodes back) |
| **Horizontal tree** | Left-to-right hierarchy overview for wide trees |
| **Mind map** | Focused branch exploration from a chosen starting tag |
| **3D (beta)** | WebGL three-dimensional force-directed graph with depth fog and camera flight |
| **Ontology explorer (beta)** | Palantir-style card canvas — bring out parents, children, related tags, and notes on demand |

### Controls & Interactions

- **Click** a tag node to inspect it in the sidebar; **double-click** to expand or collapse its children (or use branch chevrons in Mind map).
- **Click** a note node to open it in the editor (connected vault notes open read-only); click a note or group card in Explorer to inspect or take out notes.
- **Overlay toolbar**: Toggle **Notes** and **Related** edges, open **Dictionary check**, **Collapse all / Expand all**, **Fit**, **Re-center** on the selected tag, or **Change starting tag / Clear canvas**.
- **Gear panel (`⚙`)**: Adjust **Filters** (`path:`/`file:`/`tag:` search query, orphans), **Display** (arrows, fade threshold, node size, link thickness, tag size mode & basis, note link sizing, focus mode, 3D perspective & label size), and **Forces** (center, repel, link, distance, drag tension), with compact `↺` section-header resets and panel-wide restore defaults.

---

## Commands

Open the Command Palette (`Ctrl+Shift+P` / `Cmd+Shift+P`) under the **Tag Ontology** category:

| Command | Description |
| --- | --- |
| `Tag Ontology: Open Graph` | Open the interactive graph panel |
| `Tag Ontology: Open 3D graph` | Open the 3D force-directed graph directly |
| `Tag Ontology: Open Ontology Explorer` | Open the card-based Ontology Explorer directly |
| `Tag Ontology: Reload` | Reload the dictionary and rescan project documents |
| `Tag Ontology: Create Dictionary` | Create an empty tag dictionary in the current folder |
| `Tag Ontology: Set Up Project` | Initialize `.tow/` project configuration in the workspace |
| `Tag Ontology: Choose Depth Color Palette` | Pick a built-in or saved depth color palette |
| `Tag Ontology: Add Depth Color Level` | Add a color level to the active depth palette |
| `Tag Ontology: Remove Last Depth Color Level` | Remove the last color level from the active depth palette |
| `Tag Ontology: Set Depth Level Color` | Set a specific `#rrggbb` color for a depth level |
| `Tag Ontology: Save Depth Color Palette As…` | Save the current depth palette under a custom name |
| `Tag Ontology: Manage Saved Palettes` | Inspect or delete saved depth color palettes |

---

## Settings

| Setting | Default | Purpose |
| --- | --- | --- |
| `tagOntology.language` | `"auto"` | UI language: `auto` (follow VS Code) or one of 11 languages. |
| `tagOntology.kebabNames` | `false` | Accept new or renamed tags only as lowercase letters and digits joined by hyphens. |
| `tagOntology.colors.mode` | `"default"` | Tag coloring mode: `default`, `single`, or `depth`. |
| `tagOntology.colors.palette` | `"default"` | Built-in or saved palette for hierarchy depth colors. |
| `tagOntology.colors.levelColors` | `[]` | Custom depth colors as `#rrggbb` (index 0 = root). Empty uses the active palette. |
| `tagOntology.colors.savedPalettes` | `[]` | Named depth color palettes (`{ "name", "colors" }`). |
| `tagOntology.colors.tagColor` | `""` | Tag color as `#rrggbb` in `single` mode; empty uses the theme accent. |
| `tagOntology.colors.titleAccent` | `true` | Color the selected tag's sidebar title with its tag color. |
| `tagOntology.sidebar.tagListStyle` | `"chips"` | Display tags in the sidebar as `chips` or one per `list` line. |
| `tagOntology.tagSizeMode` | `"visible"` | Tag node sizing behavior: `visible`, `cumulative`, or `expanded`. |
| `tagOntology.tagSizeBasis` | `"tag+link"` | Connections counted for tag size: `tag`, `link`, or `tag+link`. |
| `tagOntology.noteLinkSize` | `true` | Scale note node size by link count; turn off for uniform note size. |
| `tagOntology.focusMode` | `"off"` | Focus highlighting scope: `off`, `neighbors`, `direct+notes`, `branch`, `branch+direct-notes`, or `branch+notes`. |
| `tagOntology.views.tree` | `true` | Show the Vertical tree mode button in graph tabs. |
| `tagOntology.views.treeHorizontal` | `true` | Show the Horizontal tree mode button in graph tabs. |
| `tagOntology.views.graph3d` | `true` | Enable the 3D graph mode button and command. |
| `tagOntology.views.explorer` | `true` | Enable the Ontology explorer mode button and command. |

---

## Related Projects

| Project | Description |
| --- | --- |
| [**`tag-ontology`**](https://github.com/NamhyeonKo/tag-ontology) | Shared core library, vault scanner (`./vault`), editor view logic (`./view`), and CLI on [npm](https://www.npmjs.com/package/tag-ontology) |
| [**`obsidian-tag-ontology`**](https://github.com/NamhyeonKo/obsidian-tag-ontology) | Obsidian community plugin with the same hierarchy model, 2D/3D/Explorer views, and dictionary format |
| [**`tag-ontology-wiki` (TOW)**](https://github.com/NamhyeonKo/tag-ontology-wiki) | Agent skills for tag-driven knowledge exploration and dictionary maintenance |

---

## Building from Source

```sh
git clone https://github.com/NamhyeonKo/vscode-tag-ontology.git
cd vscode-tag-ontology
npm ci
npm test
npm run package
```

See [`CONTRIBUTING.md`](CONTRIBUTING.md) for development guidelines, testing, and the release workflow.

## License

[MIT](LICENSE)
