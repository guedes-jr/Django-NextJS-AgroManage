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

test('article filters and pagination are sent together without empty parameters', async () => {
  const requests = [];
  const service = load({ get: async (url, options) => { requests.push({ url, params: options.params }); return { data: { results: [] } }; } });
  await service.articles(2, { search: 'ordenha', book: 'book-id', publication: 'unpublished' });
  assert.equal(requests[0].url, 'platform/wiki/articles/');
  assert.equal(requests[0].params.page, 2);
  assert.equal(requests[0].params.search, 'ordenha');
  assert.equal(requests[0].params.book, 'book-id');
  assert.equal(requests[0].params.publication, 'unpublished');
  await service.articles(1, { search: '', book: '', publication: '' });
  assert.equal(Object.hasOwn(requests[1].params, 'search'), false);
  assert.equal(Object.hasOwn(requests[1].params, 'book'), false);
  assert.equal(Object.hasOwn(requests[1].params, 'publication'), false);
  await service.articles(1, { search: '', book: '', publication: '', archive: 'archived' });
  assert.equal(requests[2].params.archive, 'archived');
});
