const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function load(article) {
  const exports = {};
  const file = '../src/app/(marketing)/ajuda/artigos/[slug]/page.tsx';
  const source = fs.readFileSync(path.join(__dirname, file), 'utf8');
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const localRequire = name => {
    if (name === '@/lib/wikiPublicServer') return { getPublishedWikiArticle: async () => article };
    if (name === '@/lib/wikiBookLink') return { publicWikiBookHref: () => '/ajuda/livro' };
    if (name === 'next/navigation') return { notFound: () => { throw new Error('not found'); } };
    if (name === 'next/link') return { __esModule: true, default: () => null };
    if (name.endsWith('.css')) return {};
    if (name.startsWith('@/components/')) return {};
    return require(name);
  };
  vm.runInNewContext(js, { exports, require: localRequire, URL, encodeURIComponent });
  return exports;
}

test('article metadata uses the published snapshot and canonical URL', async () => {
  const page = load({ slug: 'como-comecar', title: 'Guia publicado', summary: 'Resumo público', published_at: '2026-01-01T00:00:00Z' });
  const metadata = await page.generateMetadata({ params: Promise.resolve({ slug: 'como-comecar' }) });
  assert.match(metadata.title, /Guia publicado/);
  assert.equal(metadata.description, 'Resumo público');
  assert.equal(metadata.alternates.canonical, '/ajuda/artigos/como-comecar');
  assert.equal(metadata.openGraph.type, 'article');
});

test('missing articles are marked noindex', async () => {
  const metadata = await load(null).generateMetadata({ params: Promise.resolve({ slug: 'inexistente' }) });
  assert.equal(metadata.robots.index, false);
});
