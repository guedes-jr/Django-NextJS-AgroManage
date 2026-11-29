const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const output = {};
const source = fs.readFileSync(path.join(__dirname, '../src/lib/wikiHeadings.ts'), 'utf8');
vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, { exports: output });

test('collects nonempty headings with stable unique links and hierarchy', () => {
  const heading = (level, text) => ({ type: 'heading', attrs: { level }, content: [{ type: 'text', text }] });
  const doc = { type: 'doc', content: [heading(2, 'Configuração'), heading(3, 'Passo 1'), heading(2, 'Configuração'), heading(2, ' ')] };
  const headings = output.collectWikiHeadings(doc);
  assert.equal(headings.length, 3);
  assert.deepEqual(Array.from(headings, item => item.level), [2, 3, 2]);
  assert.deepEqual(Array.from(headings, item => item.id), ['wiki-heading-root-0', 'wiki-heading-root-1', 'wiki-heading-root-2']);
  assert.equal(headings[0].text, 'Configuração');
  assert.equal(output.collectWikiHeadings(doc, 'wiki-draft')[0].id, 'wiki-draft-root-0');
  assert.notEqual(output.collectWikiHeadings(doc, 'wiki-draft')[0].id, output.collectWikiHeadings(doc, 'wiki-revision')[0].id);
});
