const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

test('report exports wait for the selected filters and PDF keeps the clicked report', async () => {
  const hooks = [];
  let cursor = 0;
  let value = '90-day total';
  let resolveReport;
  const exported = [];
  const jsx = (type, props) => ({ type, props });
  const reportBody = {
    querySelectorAll(selector) {
      if (selector === '[data-tile]') return [];
      return [{ tHead: null, tBodies: [{ rows: [{ cells: [{ innerText: value }] }] }] }];
    },
  };
  const matches = (previous, deps) => previous && deps.every((dep, i) => Object.is(dep, previous.deps[i]));
  const react = {
    createContext: () => ({ Provider: 'provider' }),
    useRef: () => ({ current: reportBody }),
    useState(initial) {
      const index = cursor++;
      if (!(index in hooks)) hooks[index] = initial;
      return [hooks[index], next => { hooks[index] = next; }];
    },
    useMemo(compute, deps) {
      const index = cursor++;
      if (!matches(hooks[index], deps)) hooks[index] = { deps, value: compute() };
      return hooks[index].value;
    },
    useEffect(callback, deps) {
      const index = cursor++;
      const previous = hooks[index];
      if (matches(previous, deps)) return;
      previous?.cleanup();
      hooks[index] = { deps, cleanup: callback() };
    },
  };
  const imports = {
    react,
    'react/jsx-runtime': { jsx, jsxs: jsx },
    './dairy-reports.module.css': { default: {} },
    '@/lib/locale': { useOrganizationLocale: () => ({ t: key => key, language: 'pt-BR' }) },
    '@/services/cattleService': { cattleService: { farms: async () => [] } },
    '@/services/dairyReportService': {
      dairyReportTabs: ['resumo', 'vacas'],
      dairyReportService: { get: () => new Promise(resolve => { resolveReport = resolve; }) },
    },
    jspdf: { jsPDF: class { text() {} setFontSize() {} save() {} } },
    'jspdf-autotable': { default(pdf, table) {
      exported.push(table.body[0][0]);
      pdf.lastAutoTable = { finalY: 40 };
    } },
  };
  const exports = {};
  const source = fs.readFileSync(`${__dirname}/../src/components/cattle/DairyReports.tsx`, 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2020,
  } }).outputText;
  vm.runInNewContext(compiled, { exports, require: name => imports[name] ?? {}, AbortController,
    window: { setTimeout, clearTimeout } });
  function buttons(tree) {
    if (Array.isArray(tree)) return tree.flatMap(buttons);
    if (!tree?.props) return [];
    return tree.type === 'button' ? [tree.props] : buttons(tree.props.children);
  }
  function render() {
    cursor = 0;
    return buttons(exports.DairyReports());
  }
  const pdf = items => items.find(item => item.children.includes('PDF'));
  const wait = () => new Promise(resolve => setTimeout(resolve, 0));

  assert.equal(pdf(render()).disabled, true);
  await wait();
  resolveReport({ tab: 'resumo' });
  await wait();
  const ready = render();
  assert.equal(pdf(ready).disabled, false);
  pdf(ready).onClick();
  ready.find(item => item.children === 'dairyReport.period.30').onClick();
  value = '30-day total';
  assert.equal(pdf(render()).disabled, true);
  await wait();
  assert.deepEqual(exported, ['90-day total']);
  assert.equal(pdf(render()).disabled, true);
  resolveReport({ tab: 'resumo' });
  await wait();
  const updated = render();
  assert.equal(pdf(updated).disabled, false);
  updated.find(item => item.children === 'dairyReport.period.90').onClick();
  assert.equal(pdf(render()).disabled, true);
});
