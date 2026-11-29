const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const { getSchema } = require('@tiptap/core');
const StarterKit = require('@tiptap/starter-kit').default;

const exportsForTest = {};
const source = fs.readFileSync(path.join(__dirname, '../src/lib/wikiCallout.ts'), 'utf8');
vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, { exports: exportsForTest, require, Set });

test('editor callout and code schemas use the supported document attributes', () => {
  const schema = getSchema([StarterKit, exportsForTest.WikiCallout]);
  const callout = schema.nodes.wikiCallout.createAndFill({ variant: 'warning' }).toJSON();
  assert.equal(callout.type, 'wikiCallout');
  assert.equal(callout.attrs.variant, 'warning');
  assert.equal(callout.content[0].type, 'paragraph');
  assert.equal(schema.nodes.codeBlock.createAndFill().toJSON().attrs.language, null);
  assert.equal(schema.nodes.hardBreak.createAndFill().toJSON().type, 'hardBreak');
});
