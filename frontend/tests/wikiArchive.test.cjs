const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

test('archive and recovery send the loaded article version', async () => {
  const calls = [];
  const exports = {};
  const source = fs.readFileSync(path.join(__dirname, '../src/services/wikiService.ts'), 'utf8');
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  const api = { post: async (url, body) => { calls.push({ url, body }); return { data: {} }; } };
  vm.runInNewContext(js, { exports, require: name => name === './platformApi' ? { platformApi: api } : require(name) });
  await exports.wikiService.archive('artigo', 4, true);
  await exports.wikiService.archive('artigo', 5, false);
  assert.equal(calls[0].url, 'platform/wiki/articles/artigo/archive/');
  assert.equal(calls[0].body.expected_version, 4);
  assert.equal(calls[1].url, 'platform/wiki/articles/artigo/unarchive/');
  assert.equal(calls[1].body.expected_version, 5);
});
