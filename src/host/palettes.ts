import { PALETTE_PRESETS, type ViewSettings } from 'tag-ontology/view';

/**
 * Map a core palette change onto `tagOntology.*` keys (the part after `tagOntology.`).
 * 'custom' and 'saved:…' selections are not written: readSettings derives them from the colors.
 */
export function paletteUpdates(change: Partial<ViewSettings>): Record<string, unknown> {
  const updates: Record<string, unknown> = {};
  if (change.hierarchyPalettePreset !== undefined && Object.hasOwn(PALETTE_PRESETS, change.hierarchyPalettePreset))
    updates['colors.palette'] = change.hierarchyPalettePreset;
  if (change.hierarchyPalette) updates['colors.levelColors'] = change.hierarchyPalette;
  if (change.savedHierarchyPalettes) updates['colors.savedPalettes'] = change.savedHierarchyPalettes;
  return updates;
}
