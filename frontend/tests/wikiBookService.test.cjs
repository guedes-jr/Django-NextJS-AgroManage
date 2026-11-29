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

test('book edits send the loaded version with only requested changes', async () => {
  let request;
  const service = load({ patch: async (url, body) => { request = { url, body }; return { data: { id: 'book' } }; } });
  await service.updateBook('book', '2026-01-01T12:00:00Z', { description: 'Nova descrição' });
  assert.equal(request.url, 'platform/wiki/books/book/');
  assert.equal(request.body.expected_updated_at, '2026-01-01T12:00:00Z');
  assert.equal(request.body.description, 'Nova descrição');
  assert.equal(Object.hasOwn(request.body, 'name'), false);
});
