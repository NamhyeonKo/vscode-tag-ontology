# Tag Ontology for VS Code

Browse and edit a folder's tag ontology dictionary (`.tow/tag-dictionary.json`) and inspect document tags in Visual Studio Code.

Install `namhyeonko.tag-ontology` from the Visual Studio Marketplace or Open VSX. The sidebar's translations are machine-made and need review by native speakers.

## Sidebar

The Tag Ontology icon in the activity bar opens the Dictionary panel:

- Works in any folder without TOW: Create empty dictionary sets up `.tow/` (kept out of Git, as `tow project init` does in local mode), and an empty dictionary offers to add the first tag, review tags already used in documents, or import tags from a connected vault.
- Search tags, or start from home (root tags and all tags).
- Open a tag to see its details; step through visited tags with back and forward.
- Add, edit, rename or delete a tag in the edit form. Deleting shows a preview first, and a change to a dictionary that was edited elsewhere is detected instead of overwritten.
- Run the dictionary check.
- Open the documents that use a tag. When a connected vault is found, switch to it to read its notes (read-only) and import its concepts into the project dictionary.
- Open the interactive graph from the sidebar button or the `Tag Ontology: Open Graph` command (and open 3D or the Ontology explorer directly with `Tag Ontology: Open 3D graph` / `Tag Ontology: Open Ontology Explorer`).

## Graph Views

The graph panel visualizes the tag hierarchy and document links across **Force**, **Mind map**, **Vertical tree**, **Horizontal tree**, **3D (beta)**, and **Ontology explorer (beta)** modes (tree layouts hide notes and spring dragged tags back to place; right-click any mode button to open it in a new tab):

- Click a tag node to select it in the sidebar; double-click to expand or collapse its children (in Force/Tree/3D/Explorer) or use the branch chevrons in Mind map. Click a note node to open it (connected vault notes open read-only); click a note or group card in Explorer to inspect or take out notes from the sidebar.
- Use the overlay toolbar to toggle Notes and Related edges, open the Dictionary check, switch layouts, Collapse all / Expand all, Fit, Re-center on the selected tag, or Change starting tag / Clear canvas.
- Adjust Filters (`path:`/`file:`/`tag:` query and orphans), Display (arrows, fade threshold, node size, link thickness, perspective labels in 3D, label size), and Forces (center, repel, link, distance, drag tension) in the gear panel; switch or customize depth color palettes in the bottom-left legend when `colors.mode` is `depth`.

## Settings

| Setting | Purpose |
| --- | --- |
| `tagOntology.language` | Sidebar language: `auto` (follow VS Code) or one of 11 languages. |
| `tagOntology.kebabNames` | Accept new or renamed tags only as lowercase letters and digits joined by hyphens. Existing names are kept. |
| `tagOntology.colors.mode` | How tags are colored: `default`, `single` or `depth`. |
| `tagOntology.colors.palette` | Palette for hierarchy depth colors. |
| `tagOntology.colors.levelColors` | Depth colors as `#rrggbb`, index 0 = root; the entry count is the level count. Empty uses the palette's colors. |
| `tagOntology.colors.savedPalettes` | My palettes: named depth color palettes (`{ "name", "colors" }`). |
| `tagOntology.colors.tagColor` | Tag color as `#rrggbb`; empty uses the theme accent. |
| `tagOntology.colors.titleAccent` | Color the selected tag's title with its tag color. |
| `tagOntology.sidebar.tagListStyle` | Show tags as `chips` or one per `list` line. |
| `tagOntology.focus.enabled` | Keep the selected tag and its neighbors bright and fade the rest. |
| `tagOntology.focus.descendants` | When focus is enabled, also keep expanded descendants bright. |
| `tagOntology.focus.notes` | When focus is enabled, also keep notes on the selected tag (and descendants) bright. |
| `tagOntology.views.tree` | Show the vertical tree mode button in graph tabs. |
| `tagOntology.views.treeHorizontal` | Show the horizontal tree mode button in graph tabs. |
| `tagOntology.views.graph3d` | Enable the 3D view mode button and command. |
| `tagOntology.views.explorer` | Enable the ontology explorer mode button and command. |

Depth color palette commands (Command Palette, category Tag Ontology): Choose Depth Color Palette, Add Depth Color Level, Remove Last Depth Color Level, Set Depth Level Color, Save Depth Color Palette As…, Manage Saved Palettes. They write the user settings above.

## Packaging

Build a local `.vsix` installer directly from source:

```sh
npm ci
npm run package
```

See [`CONTRIBUTING.md`](CONTRIBUTING.md) for the release checklist and automated publishing workflow.
