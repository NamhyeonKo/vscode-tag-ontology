# Reference: Commands, Settings & Building from Source

Detailed reference for **Tag Ontology for VS Code**. For overview and quick start, see the [README](../README.md).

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
| `tagOntology.tagSizeMode` | `"cumulative"` | Tag node sizing behavior: `visible`, `cumulative`, or `expanded`. |
| `tagOntology.tagSizeBasis` | `"tag"` | Connections counted for tag size: `tag`, `link`, or `tag+link`. |
| `tagOntology.noteLinkSize` | `true` | Scale note node size by link count; turn off for uniform note size. |
| `tagOntology.focusMode` | `"off"` | Focus highlighting scope: `off`, `neighbors`, `direct+notes`, `branch`, `branch+direct-notes`, or `branch+notes`. |
| `tagOntology.views.tree` | `true` | Show the Vertical tree mode button in graph tabs. |
| `tagOntology.views.treeHorizontal` | `true` | Show the Horizontal tree mode button in graph tabs. |
| `tagOntology.views.graph3d` | `true` | Enable the 3D graph mode button and command. |
| `tagOntology.views.explorer` | `true` | Enable the Ontology explorer mode button and command. |

## Building from Source

Requires **Node.js 22.18 or later**:

```sh
git clone https://github.com/NamhyeonKo/vscode-tag-ontology.git
cd vscode-tag-ontology
npm ci
npm run lint
npm test
npm run check:package
npm run package
```

See [CONTRIBUTING.md](../CONTRIBUTING.md) for development guidelines, CSP checks, and the release workflow.
