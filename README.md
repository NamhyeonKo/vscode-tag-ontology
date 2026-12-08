# Tag Ontology for VS Code

Browse and edit a folder's tag ontology dictionary (`.tow/tag-dictionary.json`) and inspect document tags in Visual Studio Code.

Status: in development; extension ID and publisher not final. The sidebar's translations are machine-made and need review by native speakers.

## Sidebar

The Tag Ontology icon in the activity bar opens the Dictionary panel:

- Search tags, or start from home (root tags and all tags).
- Open a tag to see its details; step through visited tags with back and forward.
- Add, edit, rename or delete a tag in the edit form. Deleting shows a preview first, and a change to a dictionary that was edited elsewhere is detected instead of overwritten.
- Run the dictionary check.
- Open the documents that use a tag. When a connected vault is found, switch to it to read its notes (read-only) and import its concepts into the project dictionary.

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

Depth color palette commands (Command Palette, category Tag Ontology): Choose Depth Color Palette, Add Depth Color Level, Remove Last Depth Color Level, Set Depth Level Color, Save Depth Color Palette As…, Manage Saved Palettes. They write the user settings above.
