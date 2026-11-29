const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

function load(file, customRequire = require) {
  const exports = {};
  const source = fs.readFileSync(path.join(__dirname, file), 'utf8');
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  vm.runInNewContext(js, { exports, require: customRequire, URL, AbortController, queueMicrotask });
  return exports;
}

const headings = load('../src/lib/wikiHeadings.ts');
const imagePresentation = load('../src/lib/wikiImage.ts');
const { WikiDocument } = load('../src/components/platform/WikiDocument.tsx', name => {
  if (name === '@/lib/wikiHeadings') return headings;
  if (name === '@/lib/wikiImage') return imagePresentation;
  if (name === '@/services/wikiService') return { wikiService: {} };
  if (name === './WikiVideoPlayer') return { WikiVideoPlayer: () => null };
  return require(name);
});

test('image layout and caption render safely with backward-compatible defaults', () => {
  const image = { type: 'wikiImage', attrs: { assetId: '00000000-0000-0000-0000-000000000001', alt: 'Tanque', caption: '<legenda>', size: 'small', align: 'right' } };
  const html = renderToStaticMarkup(React.createElement(WikiDocument, { body: { type: 'doc', content: [image] } }));
  assert.match(html, /wiki-figure-small wiki-figure-right/);
  assert.match(html, /<figcaption>&lt;legenda&gt;<\/figcaption>/);
  assert.match(html, /alt="Tanque"/);
  const defaults = imagePresentation.wikiImagePresentation({ size: 'unsafe', align: 'unsafe' });
  assert.equal(defaults.size, 'full');
  assert.equal(defaults.align, 'left');
});

test('draft and revision previews use private media and distinct heading links', () => {
  const body = { type: 'doc', content: [
    { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Primeiros passos' }] },
    { type: 'wikiImage', attrs: { assetId: '00000000-0000-0000-0000-000000000001', alt: 'Imagem' } },
  ] };
  const render = prefix => renderToStaticMarkup(React.createElement(WikiDocument, { body, privateMedia: true, showToc: true, idPrefix: prefix }));
  const draft = render('wiki-draft');
  const revision = render('wiki-revision');
  assert.match(draft, /href="#wiki-draft-root-0"/);
  assert.match(draft, /id="wiki-draft-root-0"/);
  assert.match(revision, /id="wiki-revision-root-0"/);
  assert.doesNotMatch(draft, /public\/wiki\/media/);
  assert.match(draft, /Carregando imagem/);
});

test('uploaded videos use published media publicly and authenticated media in previews', () => {
  const body = { type: 'doc', content: [{ type: 'wikiUploadedVideo', attrs: { assetId: '00000000-0000-0000-0000-000000000001', title: 'Tutorial' } }] };
  const publicHtml = renderToStaticMarkup(React.createElement(WikiDocument, { body }));
  assert.match(publicHtml, /<video/);
  assert.match(publicHtml, /public\/wiki\/media/);
  const privateHtml = renderToStaticMarkup(React.createElement(WikiDocument, { body, privateMedia: true }));
  assert.doesNotMatch(privateHtml, /public\/wiki\/media/);
  assert.match(privateHtml, /Carregando vídeo/);
});

test('callouts, formatting and code render without interpreting HTML', () => {
  const body = { type: 'doc', content: [
    { type: 'wikiCallout', attrs: { variant: 'warning' }, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Aviso', marks: [{ type: 'underline' }, { type: 'strike' }] }, { type: 'hardBreak' }, { type: 'text', text: 'Linha 2' }] }] },
    { type: 'codeBlock', attrs: { language: null }, content: [{ type: 'text', text: '<script>alert(1)</script>' }] },
  ] };
  const html = renderToStaticMarkup(React.createElement(WikiDocument, { body }));
  assert.match(html, /wiki-callout-warning/);
  assert.match(html, /Atenção/);
  assert.match(html, /<u>/);
  assert.match(html, /<s>/);
  assert.match(html, /<br\/>/);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.doesNotMatch(html, /<script>/);
});

test('tables preserve merged headers and cell spans in the public rendering', () => {
  const paragraph = text => ({ type: 'paragraph', content: [{ type: 'text', text }] });
  const body = { type: 'doc', content: [{ type: 'table', content: [
    { type: 'tableRow', content: [{ type: 'tableHeader', attrs: { colspan: 2, rowspan: 1 }, content: [paragraph('Cabeçalho')] }] },
    { type: 'tableRow', content: [{ type: 'tableCell', attrs: { colspan: 1, rowspan: 2 }, content: [paragraph('Valor')] }] },
  ] }] };
  const html = renderToStaticMarkup(React.createElement(WikiDocument, { body }));
  assert.match(html, /<th[^>]*colSpan="2"/i);
  assert.match(html, /<td[^>]*rowSpan="2"/i);
  assert.match(html, /Cabeçalho/);
});
