import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { DEFAULT_VIEW_SETTINGS, PALETTE, PALETTE_PRESETS, paletteFor } from 'tag-ontology/view';
import { readSettings } from '../src/host/settings.ts';

const from = (values: Record<string, unknown>) => readSettings(key => values[key]);

test('readSettings maps the VS Code settings onto view settings', () => {
  const s = from({ language: 'ko', kebabNames: true, 'colors.mode': 'depth', 'colors.palette': 'pastel',
    'colors.tagColor': '#112233', 'colors.titleAccent': false, 'sidebar.tagListStyle': 'list' });
  assert.equal(s.language, 'ko'); assert.equal(s.kebabNames, true);
  assert.equal(s.customColors, true); assert.equal(s.hierarchyColors, true);
  assert.equal(s.hierarchyPalettePreset, 'pastel');
  assert.deepEqual(s.hierarchyPalette, paletteFor(PALETTE_PRESETS.pastel!, PALETTE.length));
  assert.equal(s.tagColor, '#112233'); assert.equal(s.titleAccent, false); assert.equal(s.tagListStyle, 'list');
});

test('readSettings: single color turns on custom colors without depth colors', () => {
  const s = from({ 'colors.mode': 'single' });
  assert.equal(s.customColors, true); assert.equal(s.hierarchyColors, false);
});

test('readSettings falls back to defaults for invalid values', () => {
  const s = from({ language: 'xx', kebabNames: 'yes', 'colors.mode': 'rainbow', 'colors.palette': 'nope',
    'colors.tagColor': 'red', 'colors.titleAccent': 1, 'sidebar.tagListStyle': 'grid' });
  assert.equal(s.language, 'auto'); assert.equal(s.kebabNames, false);
  assert.equal(s.customColors, false); assert.equal(s.hierarchyColors, false);
  assert.equal(s.hierarchyPalettePreset, ''); assert.deepEqual(s.hierarchyPalette, PALETTE);
  assert.equal(s.tagColor, ''); assert.equal(s.titleAccent, true); assert.equal(s.tagListStyle, 'chips');
});

test('the manifest defaults give the view defaults', () => {
  const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as { contributes: { configuration: { properties: Record<string, { default: unknown }> } } };
  const props = pkg.contributes.configuration.properties;
  const s = from(Object.fromEntries(Object.entries(props).map(([k, v]) => [k.replace(/^tagOntology\./, ''), v.default])));
  for (const key of ['language', 'kebabNames', 'customColors', 'hierarchyColors', 'hierarchyPalette', 'tagColor', 'titleAccent', 'tagListStyle'] as const)
    assert.deepEqual(s[key], DEFAULT_VIEW_SETTINGS[key], key);
});
