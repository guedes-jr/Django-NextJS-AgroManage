const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function load(api) {
  const exports = {};
  const source = fs.readFileSync(path.join(__dirname, '../src/services/wikiService.ts'), 'utf8');
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  vm.runInNewContext(js, { exports, require: name => name === './platformApi' ? { platformApi: api } : require(name) });
  return exports.wikiService;
}

test('chapter update sends its version and article update includes placement', async () => {
  const requests = [];
  const service = load({ patch: async (url, body) => { requests.push({ url, body }); return { data: {} }; } });
  await service.updateChapter('capitulo', '2026-01-01T12:00:00Z', { name: 'Guia', position: 2 });
  assert.equal(requests[0].url, 'platform/wiki/chapters/capitulo/');
  assert.equal(requests[0].body.expected_updated_at, '2026-01-01T12:00:00Z');
  await service.updateArticle({ id: 'artigo', book: 'livro', chapter: 'capitulo', title: 'A', summary: '', body: {}, position: 4, version: 3 });
  assert.equal(requests[1].body.chapter, 'capitulo');
  assert.equal(requests[1].body.position, 4);
  assert.equal(requests[1].body.expected_version, 3);
});
