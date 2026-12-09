import assert from 'node:assert/strict';
import test from 'node:test';
import { SUPPORTED_LOCALES, setLocale } from 'tag-ontology/view';
import { LOCAL_MESSAGES, vt } from '../src/i18n.ts';

const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map(m => m[1]).sort();

test('every locale has every key with the same placeholders', () => {
  const keys = Object.keys(LOCAL_MESSAGES.en).sort();
  for (const locale of SUPPORTED_LOCALES) {
    const messages = LOCAL_MESSAGES[locale] as Record<string, string>;
    assert.deepEqual(Object.keys(messages).sort(), keys, locale);
    for (const key of keys) {
      assert.ok(messages[key]!.trim(), `${locale} ${key}`);
      assert.deepEqual(placeholders(messages[key]!), placeholders((LOCAL_MESSAGES.en as Record<string, string>)[key]!), `${locale} ${key}`);
    }
  }
});

test('vt follows the locale set through tag-ontology/view', () => {
  setLocale('ko');
  assert.equal(vt('vscode.importToProject'), LOCAL_MESSAGES.ko['vscode.importToProject']);
  setLocale('en');
  assert.equal(vt('vscode.imported', { tag: 'rag' }), 'Imported #rag into the project dictionary.');
  assert.equal(vt('vscode.notFoundBody', {}), '{path} does not exist yet. Create an empty dictionary to start adding tags.');
});
