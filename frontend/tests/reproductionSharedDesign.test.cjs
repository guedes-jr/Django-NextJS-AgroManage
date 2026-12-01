const locale = require('./helpers/locale.cjs');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function load(file, modules = {}, globals = {}) {
  const state = [];
  let cursor = 0;
  const exports = {};
  const source = fs.readFileSync(path.join(__dirname, '../src/components', file), 'utf8');
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2020 } }).outputText, {
    exports, console, ...globals,
    require(name) {
      if (Object.hasOwn(modules, name)) return modules[name];
      if (name === '@/lib/locale') return locale;
      if (name === 'react') return {
        useState(initial) { const i = cursor++; if (!(i in state)) state[i] = typeof initial === 'function' ? initial() : initial; return [state[i], value => { state[i] = typeof value === 'function' ? value(state[i]) : value; }]; },
        useMemo: callback => callback(), useCallback: callback => callback, useEffect() {}, useRef: initial => ({ current: initial }), useId: () => "test-select",
      };
      if (name === 'react/jsx-runtime') return { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }), Fragment: 'fragment' };
      if (name === 'next/image') return { default: 'image' };
      return new Proxy({}, { get: (_, key) => key });
    },
  });
  return { exports, seed(values) { state.splice(0, state.length, ...values); }, render(name, props) { cursor = 0; return exports[name](props); } };
}
function all(node, predicate) {
  if (!node || typeof node !== 'object') return [];
  return [...(predicate(node) ? [node] : []), ...[node.props?.children].flat(Infinity).flatMap(child => all(child, predicate))];
}

test('shared phase cards keep the same design and compact navigation for cattle and swine', () => {
  const app = load('reproducao/ReproducaoLayout.tsx');
  let selected;
  const props = { phases: [{ id: 'heifers', label: 'Novilhas', icon: 'cow', count: 3 }, { id: 'dry', label: 'Vacas secas', icon: 'milk-off', count: 1 }], onSelect: value => { selected = value; } };
  let tree = app.render('ReproducaoPhaseCards', props);
  const cards = all(tree, n => n.props?.className === 'repro-phase-card');
  assert.equal(cards.length, 2);
  cards[1].props.onClick(); assert.equal(selected, 'dry');
  all(tree, n => n.props?.['aria-label'] === 'Lista compacta')[0].props.onClick();
  tree = app.render('ReproducaoPhaseCards', props);
  assert.equal(all(tree, n => n.props?.className === 'repro-phase-grid is-compact').length, 1);
  const tabs = app.render('ReproducaoPhaseTabs', { ...props, selected: 'heifers' });
  assert.equal(all(tabs, n => n.props?.className === 'repro-phase-tab is-active').length, 1);
});

test('server pagination retains the shared table design and does not slice a server page twice', () => {
  const app = load('ui/DataTable.tsx');
  let next, size;
  const tree = app.render('DataTable', { columns: [{ key: 'identifier', label: 'Brinco' }], rows: Array.from({ length: 10 }, (_, i) => ({ id: i+91, identifier: `V-${i+91}` })),
    pagination: { page: 9, pageSize: 10, total: 105, onPageChange: value => { next = value; }, onPageSizeChange: value => { size = value; } } });
  assert.equal(all(tree, n => n.type === 'td').length, 10);
  all(tree, n => n.props?.title === 'Próxima página')[0].props.onClick(); assert.equal(next, 10);
  all(tree, n => n.type === 'select')[0].props.onChange({ target: { value: '20' } }); assert.equal(size, 20);
});

test('existing client pagination and conditional row actions are preserved', () => {
  const app = load('ui/DataTable.tsx');
  const props = { columns: [{ key: 'identifier', label: 'Brinco' }], rows: Array.from({ length: 20 }, (_, i) => ({ id: i+1, identifier: `V-${i+1}`, lactating: i === 0 })), actions: [{ label: 'Secar', onClick() {}, shouldShow: row => row.lactating }] };
  let tree = app.render('DataTable', props);
  assert.equal(all(tree, n => n.props?.title === 'Secar').length, 1);
  all(tree, n => n.props?.title === 'Próxima página')[0].props.onClick();
  tree = app.render('DataTable', props);
  assert.equal(all(tree, n => n.props?.title === 'Secar').length, 0);
  assert.ok(all(tree, n => n.type === 'td').some(n => n.props.children === 'V-11'));
});


test('cattle reproduction forms reuse the swine modal while preserving dates and save commands', async () => {
  const app = load('cattle/CattleReproductionForm.tsx');
  let received, saved = 0;
  const spec = { title: 'Cobertura / IA', initial: { mating_date: '2026-10-31' }, fields: [{ name: 'mating_date', label: 'Data', type: 'date', max: '2026-10-31', required: true }], save: async values => { received = values; } };
  const modal = app.render('CattleReproductionForm', { spec, onClose() {}, onSaved() { saved++; } });
  assert.equal(modal.type, 'ReproducaoModal');
  assert.equal(modal.props.fields[0].max, '2026-10-31');
  assert.equal(modal.props.fields[0].initialValue, '2026-10-31');
  const values = { mating_date: '2026-10-31' };
  await modal.props.onConfirm(values);
  assert.equal(received, values);
  assert.equal(saved, 1);
});


test('complete animal registration keeps sections and uses reproduction modal presentation', () => {
  const app = load('cattle/CattleReproductionForm.tsx');
  const spec = { title: 'Cadastrar vaca', sections: [{ id: 'animal', title: 'Dados do animal' }], fields: [{ name: 'identifier', section: 'animal', label: 'Brinco', required: true }], save: async () => {} };
  const form = app.render('CattleReproductionForm', { spec, onClose() {}, onSaved() {} });
  assert.equal(form.type, 'CattleForm');
  assert.equal(form.props.reproduction, true);
  assert.equal(form.props.spec, spec);
});

test('every cattle phase shares list and details actions even for read-only users', () => {
  const app = load('cattle/CattleReproduction.tsx');
  let opened;
  for (const selected of ['heifers', 'cows', 'pregnant', 'lactating', 'dry']) {
    const animal = { id: selected, reproductive_status: 'vazia' };
    const tree = app.render('CattleReproduction', { selected, counts: {}, animals: [animal], canWrite: false, onHistory: value => { opened = value; } });
    const table = all(tree, node => node.type === 'ReproducaoTabContent')[0];
    assert.ok(table);
    assert.equal(table.props.actions.length, 1);
    table.props.actions[0].onClick({ animal });
    assert.equal(opened, animal);
  }
});

test('dairy group diagnosis displays a separate confirmation before committing', async () => {
  const confirmed = [];
  let changes = 0, closed = 0;
  const app = load('cattle/dairy/DairyGroupProcedure.tsx', {
    './dairyLabels': { day: value => value, localToday: () => '2026-11-30' },
    '@/services/cattleService': { cattleService: {
      reviewDairyDiagnosis: async values => {
        assert.deepEqual([...values.animals], ['a', 'b']);
        assert.equal(values.farm, 'farm-1');
        return { preview_token: 'review-1', animals: [{ id: 'a', identifier: 'A' }, { id: 'b', identifier: 'B' }] };
      },
      confirmDairyDiagnosis: async token => confirmed.push(token),
    } },
  });
  const animals = ['a', 'b'].map(id => ({ id, identifier: id.toUpperCase(), farm: 'farm-1' }));
  const props = { mode: 'diagnosis', animals, canUseSemenStock: false, onDone: () => changes++, onClose: () => closed++ };
  const render = () => app.render('DairyGroupProcedure', props);
  const prepare = render();
  assert.equal(prepare.type, 'ReproducaoModal');
  assert.equal(prepare.props.closeOnConfirm, false);
  await prepare.props.onConfirm({ diagnosis_date: '2026-11-29', result: 'positive' });
  assert.equal(confirmed.length, 0);
  const review = render();
  assert.match(review.props.subtitle, /A · B/);
  assert.equal(review.props.fields.length, 0);
  await review.props.onConfirm({});
  assert.deepEqual(confirmed, ['review-1']);
  assert.equal(changes, 1);
  assert.equal(closed, 0);
});

test('guided dairy launch offers only group procedures that all selected animals can receive', () => {
  const herd = load('cattle/dairy/DairyHerd.tsx');
  const app = load('cattle/dairy/DairyLaunch.tsx', {
    './DairyHerd': { eligibleFor: herd.exports.eligibleFor, Pager: 'Pager' },
    './dairyLabels': { localToday: () => '2026-11-30' },
  });
  const cow = { id: 'a', identifier: 'A', farm: 'one', category: 'Vaca', gender: 'F', reproductive_status: 'gestante', situation: 'pregnant', is_lactating: true };
  const heifer = { ...cow, id: 'b', identifier: 'B', category: 'Novilha', is_lactating: false, situation: 'dry_pregnant' };
  const calls = [];
  const props = { farm: '', refresh: 0, canWrite: true, manager: true, onGroup: (mode, rows) => calls.push([mode, ...rows.map(row => row.id)]) };
  app.seed([[cow, heifer]]);
  let tree = app.render('DairyLaunch', props);
  let buttons = all(tree, node => node.type === 'button' && node.props?.['data-active'] === false);
  assert.equal(buttons.length, 1);
  buttons[0].props.onClick();
  assert.deepEqual(calls, [['birth', 'a', 'b']]);
  assert.ok(all(tree, node => node.type === 'p' && String(node.props?.children).includes('situações diferentes')).length);

  app.seed([[cow, { ...heifer, farm: 'two' }]]);
  tree = app.render('DairyLaunch', props);
  buttons = all(tree, node => node.type === 'button' && node.props?.['data-active'] === false);
  assert.equal(buttons.length, 0);
});

test('dairy breeding form exposes stock fields for the stock source only', () => {
  const app = load('cattle/dairy/DairyGroupProcedure.tsx', { './dairyLabels': { localToday: () => '2026-11-30' } });
  const props = { mode: 'mating', animals: [{ id: 'a', identifier: 'A' }, { id: 'b', identifier: 'B' }], canUseSemenStock: true, inline: true };
  const form = app.render('DairyGroupProcedure', props);
  const fields = Object.fromEntries(form.props.fields.map(field => [field.name, field]));
  assert.equal(form.props.inline, true);
  assert.equal(fields.semen_origin.choices, true);
  assert.equal(fields.semen_lot.showIf({ operation: 'ai', semen_origin: 'external' }), false);
  assert.equal(fields.semen_lot.showIf({ operation: 'ai', semen_origin: 'stock' }), true);
  assert.equal(fields.semen_lot.showIf({ operation: 'natural', semen_origin: 'stock' }), false);
  assert.equal(fields.sire_info.showIf({ operation: 'ai', semen_origin: 'stock' }), false);
});

test('dairy autocomplete drops stale suggestions and selects a unique match by keyboard', () => {
  const app = load('cattle/dairy/DairyAnimalSelect.tsx', { './dairyLabels': { situationLabel: situation => situation } });
  const estrela = { id: 'a', identifier: '001', name: 'Estrela', farm_name: 'Boa Vista', situation: 'ready' };
  const amora = { ...estrela, id: 'b', identifier: '002', name: 'Amora' };
  const searchResult = (query, row) => ({ key: JSON.stringify(['farm', query, 1, 0, 'pt-BR']), rows: [row], count: 1 });
  const picks = [];
  const props = { farm: 'farm', refresh: 0, selected: [estrela], locked: false, onToggle: row => picks.push(row.id) };
  const render = () => app.render('DairyAnimalSelect', props);
  const combobox = tree => all(tree, node => node.props?.role === 'combobox')[0];
  const options = tree => all(tree, node => node.props?.role === 'option');
  const enter = { key: 'Enter', nativeEvent: { isComposing: false }, preventDefault() {} };

  app.seed([true, 'Estrela', 1, '', searchResult('Estrela', estrela)]);
  assert.equal(options(render())[0].props['aria-selected'], true);
  combobox(render()).props.onChange({ target: { value: 'Amora' } });
  assert.equal(options(render()).length, 0);
  combobox(render()).props.onKeyDown(enter);
  assert.deepEqual(picks, []);

  app.seed([true, 'Amora', 1, '', searchResult('Amora', amora)]);
  combobox(render()).props.onKeyDown(enter);
  assert.deepEqual(picks, ['b']);
  assert.equal(combobox(render()).props['aria-expanded'], false);
});

test('guided scrolling honors reduced motion and keeps the next field within view', () => {
  const scrolls = [];
  let reduced = false;
  const { scrollToReproductionStep } = load('reproducao/scrollToReproductionStep.ts', {}, {
    window: { matchMedia: () => ({ matches: reduced }) },
  }).exports;
  const element = { scrollIntoView: options => scrolls.push(options) };
  scrollToReproductionStep(element);
  reduced = true;
  scrollToReproductionStep(element, 'nearest');
  assert.deepEqual(scrolls.map(({ behavior, block }) => [behavior, block]), [
    ['smooth', 'start'],
    ['instant', 'nearest'],
  ]);
});
