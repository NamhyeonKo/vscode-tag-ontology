import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { choosePalette, deletePalette, editPalette, resizePalette, savePalette } from 'tag-ontology/view';
import { paletteUpdates } from '../src/host/palettes.ts';
import { readSettings } from '../src/host/settings.ts';

const settings = readSettings(key => ({ 'colors.palette': 'default', 'colors.savedPalettes': [{ name: 'Mine', colors: ['#123456'] }] } as Record<string, unknown>)[key]);

test('paletteUpdates: a preset writes the palette and its colors', () => {
  const change = choosePalette(settings, 'pastel')!;
  assert.deepEqual(paletteUpdates(change), { 'colors.palette': 'pastel', 'colors.levelColors': change.hierarchyPalette });
});

test('paletteUpdates: custom and saved choices do not write colors.palette', () => {
  const edited = paletteUpdates(editPalette(settings, ['#111111']));
  assert.deepEqual(edited, { 'colors.levelColors': ['#111111'] });
  assert.deepEqual(paletteUpdates(choosePalette(settings, 'saved:Mine')!), { 'colors.levelColors': ['#123456'] });
});

test('paletteUpdates: saving and deleting write the saved palettes', () => {
  const saved = savePalette(settings, 'Study');
  assert.deepEqual(paletteUpdates(saved), { 'colors.savedPalettes': saved.savedHierarchyPalettes });
  const deleted = deletePalette(settings, 'Mine')!;
  assert.deepEqual(paletteUpdates(deleted), { 'colors.savedPalettes': [] });
});

test('paletteUpdates: resizing a preset keeps colors.palette and updates colors.levelColors', () => {
  const resized = resizePalette(settings, 1)!;
  assert.deepEqual(paletteUpdates(resized), { 'colors.palette': 'default', 'colors.levelColors': resized.hierarchyPalette });
});

test('the palette commands are contributed under Tag Ontology', () => {
  const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as { contributes: { commands: { command: string; title: string; category: string }[] } };
  const ids = ['choosePalette', 'addPaletteLevel', 'removePaletteLevel', 'setPaletteColor', 'savePaletteAs', 'managePalettes'].map(id => 'tagOntology.' + id);
  for (const id of ids) {
    const command = pkg.contributes.commands.find(c => c.command === id);
    assert.ok(command, id); assert.equal(command.category, 'Tag Ontology'); assert.match(command.title, /^%command\.\w+%$/);
  }
});
