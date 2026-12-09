import { sanitizeViewSettings, type ViewSettings } from 'tag-ontology/view';

/** Build the view settings from VS Code's `tagOntology.*` values; `key` is the part after `tagOntology.`. */
export function readSettings(get: (key: string) => unknown): ViewSettings {
  const mode = get('colors.mode');
  return sanitizeViewSettings(
    {
      language: get('language'),
      kebabNames: get('kebabNames'),
      customColors: mode === 'single' || mode === 'depth',
      hierarchyColors: mode === 'depth',
      hierarchyPalettePreset: get('colors.palette'),
      hierarchyPalette: get('colors.levelColors'),
      savedHierarchyPalettes: get('colors.savedPalettes'),
      tagColor: get('colors.tagColor'),
      titleAccent: get('colors.titleAccent'),
      tagListStyle: get('sidebar.tagListStyle'),
      focus: get('focus.enabled'),
      focusDescendants: get('focus.descendants'),
      focusNotes: get('focus.notes'),
      enableTree: get('views.tree'),
      enableTreeHorizontal: get('views.treeHorizontal'),
      enable3d: get('views.graph3d'),
      enableExplorer: get('views.explorer'),
    },
    '.vscode',
  );
}
