import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const LOCALES = ['de', 'es', 'fr', 'it', 'ja', 'ko', 'pt-br', 'ru', 'zh-cn', 'zh-tw'];
const en = JSON.parse(readFileSync('package.nls.json', 'utf8')) as Record<string, string>;

test('every %key% in package.json has an English string', () => {
  const used = [...readFileSync('package.json', 'utf8').matchAll(/"%([^%"]+)%"/g)].map(m => m[1]!);
  assert.ok(used.length > 0);
  for (const key of used) assert.ok(Object.hasOwn(en, key), key);
});

test('each package.nls.<locale>.json has exactly the English keys', () => {
  for (const locale of LOCALES) {
    const file = JSON.parse(readFileSync(`package.nls.${locale}.json`, 'utf8')) as Record<string, string>;
    assert.deepEqual(Object.keys(file).sort(), Object.keys(en).sort(), locale);
    for (const value of Object.values(file)) assert.ok(typeof value === 'string' && value.trim(), locale);
  }
});

test('the sidebar is its own activity bar tab', () => {
  const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as { contributes: { viewsContainers: unknown; views: unknown } };
  assert.deepEqual(pkg.contributes.viewsContainers, { activitybar: [{ id: 'tagOntology', title: '%view.container%', icon: 'media/tags.svg' }] });
  assert.deepEqual(pkg.contributes.views, { tagOntology: [{ type: 'webview', id: 'tagOntology.sidebar', name: '%view.sidebar%' }] });
});

test('the configuration has all sidebar and graph settings', () => {
  const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as { contributes: { commands: { command: string }[]; configuration: { properties: object } } };
  assert.ok(pkg.contributes.commands.some(item => item.command === 'tagOntology.open3dGraph'));
  assert.ok(pkg.contributes.commands.some(item => item.command === 'tagOntology.openExplorer'));
  assert.deepEqual(Object.keys(pkg.contributes.configuration.properties).sort(), [
    'tagOntology.colors.levelColors', 'tagOntology.colors.mode', 'tagOntology.colors.palette', 'tagOntology.colors.savedPalettes', 'tagOntology.colors.tagColor', 'tagOntology.colors.titleAccent',
    'tagOntology.focus.descendants', 'tagOntology.focus.enabled', 'tagOntology.focus.notes', 'tagOntology.focusMode',
    'tagOntology.kebabNames', 'tagOntology.language', 'tagOntology.noteLinkSize', 'tagOntology.sidebar.tagListStyle',
    'tagOntology.tagSizeBasis', 'tagOntology.tagSizeMode',
    'tagOntology.views.explorer', 'tagOntology.views.graph3d', 'tagOntology.views.tree', 'tagOntology.views.treeHorizontal']);
});
