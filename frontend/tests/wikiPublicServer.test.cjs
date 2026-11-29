const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function load(fetch) {
  const exports = {};
  const source = fs.readFileSync(path.join(__dirname, '../src/lib/wikiPublicServer.ts'), 'utf8');
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  const localRequire = name => name === 'server-only' ? {} : name === 'react' ? { cache: fn => fn } : require(name);
  vm.runInNewContext(js, { exports, require: localRequire, fetch, AbortSignal, process: { env: { NEXT_PUBLIC_BACKEND_URL: 'http://backend:8000' } } });
  return exports;
}

test('article requests use only the public endpoint and do not cache', async () => {
  const calls = [];
  const api = load(async (url, options) => { calls.push({ url, options }); return { ok: true, status: 200, json: async () => ({ slug: 'guia' }) }; });
  assert.equal((await api.getPublishedWikiArticle('guia')).slug, 'guia');
  assert.equal(calls[0].url, 'http://backend:8000/api/v1/public/wiki/articles/guia/');
  assert.equal(calls[0].options.cache, 'no-store');
  assert.equal(calls[0].options.credentials, 'omit');
  assert.equal(await api.getPublishedWikiArticle('../privado'), null);
  assert.equal(calls.length, 1);
  assert.equal(await load(async () => ({ status: 404 })).getPublishedWikiArticle('ausente'), null);
  await assert.rejects(load(async () => ({ status: 503, ok: false })).getPublishedWikiArticle('guia'), /central de ajuda/);
});

test('sitemap follows page numbers, never a supplied next URL, and omits invalid entries', async () => {
  const calls = [];
  const api = load(async url => {
    calls.push(url);
    const first = calls.length === 1;
    return { ok: true, json: async () => ({ next: first ? 'https://untrusted.example/' : null, results: first ? [{ slug: 'guia', published_at: '2026-01-01T00:00:00Z' }] : [{ slug: '../invalid', published_at: '2026-01-01T00:00:00Z' }, { slug: 'segundo', published_at: '2026-01-02T00:00:00Z' }] }) };
  });
  const entries = await api.getPublishedWikiSitemap();
  assert.equal(calls[1], 'http://backend:8000/api/v1/public/wiki/sitemap/?page=2&page_size=100');
  assert.deepEqual(Array.from(entries, item => item.slug), ['guia', 'segundo']);
});
