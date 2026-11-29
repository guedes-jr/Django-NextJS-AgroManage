const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const { getSchema } = require('@tiptap/core');
const { TableKit } = require('@tiptap/extension-table');
const { EditorState } = require('@tiptap/pm/state');
const { CellSelection, mergeCells, splitCell } = require('@tiptap/pm/tables');
const StarterKit = require('@tiptap/starter-kit').default;

const exportsForTest = {};
const source = fs.readFileSync(path.join(__dirname, '../src/lib/wikiTable.ts'), 'utf8');
vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, { exports: exportsForTest });

test('merging is limited to valid tables of at most 20 rows and columns', () => {
  const canMerge = exportsForTest.wikiTableAllowsMerge;
  assert.equal(canMerge(20, [10, 10]), true);
  assert.equal(canMerge(21, [1, 1]), false);
  assert.equal(canMerge(2, [20, 1]), false);
  assert.equal(canMerge(2, [0, 1]), false);
  assert.equal(canMerge(2, []), false);
});

test('the editor table commands merge and split using accepted cell attributes', () => {
  const schema = getSchema([StarterKit, TableKit]);
  const cell = () => schema.nodes.tableCell.createAndFill();
  const row = () => schema.nodes.tableRow.create(null, [cell(), cell()]);
  const doc = schema.nodes.doc.create(null, [schema.nodes.table.create(null, [row(), row()]), schema.nodes.paragraph.create()]);
  const positions = [];
  doc.descendants((node, position) => { if (node.type.name === 'tableCell') positions.push(position); });
  let state = EditorState.create({ doc, selection: CellSelection.create(doc, positions[0], positions[1]) });
  assert.equal(mergeCells(state, transaction => { state = state.apply(transaction); }), true);
  const attrs = state.doc.toJSON().content[0].content[0].content[0].attrs;
  assert.equal(attrs.colspan, 2);
  assert.equal(attrs.rowspan, 1);
  assert.equal(attrs.colwidth, null);
  assert.equal(attrs.align, null);
  assert.equal(splitCell(state, transaction => { state = state.apply(transaction); }), true);
  assert.equal(state.doc.toJSON().content[0].content[0].content.length, 2);
});
