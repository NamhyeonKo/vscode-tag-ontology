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
  for (const key of ['language', 'kebabNames', 'customColors', 'hierarchyColors', 'hierarchyPalette', 'tagColor', 'titleAccent', 'tagListStyle', 'focus', 'focusDescendants', 'focusNotes', 'enableTree', 'enableTreeHorizontal', 'enable3d', 'enableExplorer'] as const)
    assert.deepEqual(s[key], DEFAULT_VIEW_SETTINGS[key], key);
});

test('readSettings maps focus and graph view toggles', () => {
  const s = from({ 'focus.enabled': true, 'focus.descendants': false, 'focus.notes': false, 'views.tree': false, 'views.treeHorizontal': false, 'views.graph3d': false, 'views.explorer': false });
  assert.equal(s.focus, true);
  assert.equal(s.focusDescendants, false);
  assert.equal(s.focusNotes, false);
  assert.equal(s.enableTree, false);
  assert.equal(s.enableTreeHorizontal, false);
  assert.equal(s.enable3d, false);
  assert.equal(s.enableExplorer, false);
});

test('readSettings: level colors that differ from the preset become the working copy', () => {
  const s = from({ 'colors.palette': 'default', 'colors.levelColors': ['#111111', '#222222'] });
  assert.deepEqual(s.hierarchyPalette, ['#111111', '#222222']);
  assert.equal(s.hierarchyPalettePreset, 'custom');
});

test('readSettings: level colors with an invalid entry fall back to the preset', () => {
  const s = from({ 'colors.palette': 'pastel', 'colors.levelColors': ['#111111', 'red', 3] });
  assert.deepEqual(s.hierarchyPalette, paletteFor(PALETTE_PRESETS.pastel!, PALETTE.length));
  assert.equal(s.hierarchyPalettePreset, 'pastel');
});

test('readSettings: saved palettes are read', () => {
  const s = from({ 'colors.savedPalettes': [{ name: 'Mine', colors: ['#123456'] }] });
  assert.deepEqual(s.savedHierarchyPalettes, [{ name: 'Mine', colors: ['#123456'] }]);
});

test('the manifest declares the palette settings', () => {
  type StringItemSchema = { type: string; pattern?: string; format?: string };
  type PropSchema = {
    type: string;
    default: unknown;
    format?: string;
    items?: StringItemSchema & { properties?: { colors?: { items?: StringItemSchema } } };
  };
  const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as { contributes: { configuration: { properties: Record<string, PropSchema> } } };
  const props = pkg.contributes.configuration.properties;
  const level = props['tagOntology.colors.levelColors']!;
  assert.equal(level.type, 'array'); assert.deepEqual(level.default, []);
  assert.ok(level.items);
  assert.equal(level.items.type, 'string'); assert.equal(level.items.pattern, '^#[0-9a-fA-F]{6}$');
  assert.equal(level.items.format, 'color-hex');
  const saved = props['tagOntology.colors.savedPalettes']!;
  assert.equal(saved.type, 'array'); assert.deepEqual(saved.default, []);
  assert.ok(saved.items);
  assert.equal(saved.items.type, 'object');
  const savedColors = saved.items.properties?.colors?.items;
  assert.ok(savedColors);
  assert.equal(savedColors.type, 'string'); assert.equal(savedColors.pattern, '^#[0-9a-fA-F]{6}$');
  assert.equal(savedColors.format, 'color-hex');
  const tagColor = props['tagOntology.colors.tagColor']!;
  assert.equal(tagColor.format, undefined);
});
