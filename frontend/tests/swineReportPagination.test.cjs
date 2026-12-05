const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

test('report pagination reaches every row and resets when filters change', () => {
  let state;
  const exports = {};
  const source = fs.readFileSync('src/app/home/relatorios/rebanho/ReportPagination.tsx', 'utf8');
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText, {
    exports, Intl,
    require(name) {
      if (name === 'react') return { useState: initial => [state ?? (state = initial), value => { state = value; }] };
      return {};
    },
  });
  const items = Array.from({ length: 23 }, (_, i) => i + 1);
  let result = exports.useReportPage(items);
  assert.equal(result.rows.length, 10);
  result.setPage(2);
  result = exports.useReportPage(items);
  assert.deepEqual(Array.from(result.rows), [21, 22, 23]);
  assert.equal(result.pages, 3);
  result = exports.useReportPage([11, 12]);
  assert.equal(result.page, 0);
  assert.deepEqual(Array.from(result.rows), [11, 12]);
});

test('page size can reach 1000, resets the page and rejects unsupported values', () => {
  let state;
  const exports = {};
  const source = fs.readFileSync('src/app/home/relatorios/rebanho/ReportPagination.tsx', 'utf8');
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText, {
    exports, Intl,
    require(name) { return name === 'react' ? { useState: initial => [state ?? (state = initial), value => { state = value; }] } : {}; },
  });
  const items = Array.from({ length: 1025 }, (_, i) => i);
  let result = exports.useReportPage(items);
  result.setPage(5);
  result = exports.useReportPage(items);
  result.setSize(1000);
  result = exports.useReportPage(items);
  assert.equal(result.page, 0);
  assert.equal(result.pages, 2);
  assert.equal(result.rows.length, 1000);
  result.setPage(1);
  result = exports.useReportPage(items);
  assert.equal(result.rows.length, 25);
  result.setSize(1001);
  assert.equal(exports.useReportPage(items).size, 1000);
});
