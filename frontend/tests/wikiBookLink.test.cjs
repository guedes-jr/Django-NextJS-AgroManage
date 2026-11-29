const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function load(file, globals = {}) {
  const exports = {};
  const source = fs.readFileSync(path.join(__dirname, file), 'utf8');
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  vm.runInNewContext(js, { exports, require: name => name === './platformApi' ? { platformApi: {} } : require(name), URLSearchParams, ...globals });
  return exports;
}

test('identified and legacy book links preserve their distinct scopes', () => {
  const { publicWikiBookHref } = load('../src/lib/wikiBookLink.ts');
  const identified = new URL(publicWikiBookHref('Mesmo nome', '12345678-1234-1234-1234-123456789012'), 'https://example.com');
  const legacy = new URL(publicWikiBookHref('Mesmo nome', null), 'https://example.com');
  assert.equal(identified.searchParams.get('livro'), '12345678-1234-1234-1234-123456789012');
  assert.equal(identified.searchParams.get('antigo'), null);
  assert.equal(legacy.searchParams.get('antigo'), '1');
  assert.equal(legacy.searchParams.get('nome'), 'Mesmo nome');
});

test('public book queries include identity or legacy filter without credentials', async () => {
  const calls = [];
  const { publicWikiArticles } = load('../src/services/wikiService.ts', { fetch: async (url, options) => { calls.push({ url, options }); return { ok: true, json: async () => ({ results: [] }) }; } });
  await publicWikiArticles(1, '', new AbortController().signal, 'Mesmo nome', '12345678-1234-1234-1234-123456789012');
  await publicWikiArticles(1, '', new AbortController().signal, 'Mesmo nome', '', true);
  const identified = new URL(calls[0].url, 'https://example.com');
  const legacy = new URL(calls[1].url, 'https://example.com');
  assert.equal(identified.searchParams.get('book_id'), '12345678-1234-1234-1234-123456789012');
  assert.equal(legacy.searchParams.get('legacy'), '1');
  assert.equal(calls[0].options.credentials, 'omit');
});
