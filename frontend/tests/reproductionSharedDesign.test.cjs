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

test('dairy mating offers two methods and only the fields for the selected semen source', async () => {
  const saves = [];
  const app = load('cattle/dairy/DairyMating.tsx', {
    './dairyLabels': { localToday: () => '2026-11-30' },
    '@/services/cattleService': { cattleService: {
      action: async (...values) => saves.push(values),
      registerDairyInsemination: async (...values) => saves.push(values),
    } },
  });
  const props = { animal: { id: 'cow', farm: 'farm' }, inline: true, canUseStock: true, onClose() {}, onSaved() {} };
  const modal = app.render('DairyMating', props);
  const visible = values => modal.props.fields.filter(field => !field.showIf || field.showIf(values)).map(field => field.name);
  assert.deepEqual(Array.from(modal.props.fields[0].options, option => option.value), ['ai', 'natural']);
  assert.deepEqual(Array.from(visible({})), ['mating_type']);
  assert.ok(visible({ mating_type: 'ai', semen_origin: 'external' }).includes('semen_dose_cost'));
  const stock = visible({ mating_type: 'ai', semen_origin: 'stock' });
  assert.ok(stock.includes('semen_lot') && stock.includes('inseminator') && !stock.includes('semen_dose_cost'));
  const natural = visible({ mating_type: 'natural', semen_origin: 'stock' });
  assert.deepEqual(Array.from(natural), ['mating_type', 'mating_date', 'bull']);
  await modal.props.onConfirm({ mating_type: 'natural', mating_date: '2026-11-30', bull: 'Touro 27' });
  assert.equal(saves[0][3].sire_info, 'Touro 27');
  await modal.props.onConfirm({ mating_type: 'ai', mating_date: '2026-11-30', sire_info: 'Lote X', semen_dose_cost: '35.00' });
  assert.equal(saves[1][2].semen_dose_cost, '35.00');
});


test('guided IATF stage sends the selected outcome with its date and fields', async () => {
  const saved = [];
  const app = load('cattle/dairy/DairyProtocolStage.tsx', {
    './dairyLabels': { localToday: () => '2026-11-30', day: date => date },
    '@/services/dairyReproductionService': { dairyReproduction: { protocolStage: async (...values) => saved.push(values) } },
  });
  const modal = app.render('DairyProtocolStage', {
    animal: { id: 'cow', farm: 'farm' },
    stage: { step: 'stage', date: '2026-11-30', start_date: '2026-11-22', title: 'Retirada do dispositivo (D8)' },
    inline: true, onClose() {}, onSaved() {},
  });
  assert.equal(modal.props.title, 'Retirada do dispositivo (D8)');
  assert.equal(modal.props.confirmWhen({}), false);
  const visible = outcome => Array.from(modal.props.fields.filter(field => !field.showIf || field.showIf({ outcome })), field => field.name);
  assert.deepEqual(visible('done'), ['outcome', 'performed_date', 'cost']);
  assert.deepEqual(visible('rescheduled'), ['outcome', 'reschedule_date', 'notes']);
  await modal.props.onConfirm({ outcome: 'done', performed_date: '2026-11-30', cost: '20.50' });
  await modal.props.onConfirm({ outcome: 'rescheduled', reschedule_date: '2026-12-02', notes: 'Equipe indisponível' });
  assert.equal(saved[0][2].cost, '20.50');
  assert.equal(saved[1][2].expected_date, '2026-11-30');
  assert.equal(saved[1][2].date, '2026-12-02');
  assert.equal(saved[1][2].notes, 'Equipe indisponível');
  assert.equal(saved[1][2].cost, undefined);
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

test('starting dairy IATF offers the two standard durations and posts the selected schedule', async () => {
  const commands = [];
  const app = load('cattle/dairy/DairyProtocolStart.tsx', {
    './dairyLabels': { localToday: () => '2026-11-30', day: date => date },
    '@/services/cattleOperationsService': { cattleOperations: { command: async (...args) => commands.push(args) } },
  }, { crypto: { randomUUID: () => 'request-1' } });
  const props = { animal: { id: 'cow-1', identifier: '001' }, inline: true, onClose() {}, onSaved() {} };
  const render = () => app.render('DairyProtocolStart', props);
  const buttons = tree => all(tree, node => node.type === 'button' && 'aria-pressed' in node.props);

  const initial = buttons(render());
  assert.deepEqual(initial.map(node => node.props.children), ['Ciclando', 'Não ciclando']);
  initial[1].props.onClick();
  assert.deepEqual(buttons(render()).map(node => node.props.children), ['Ciclando', 'Não ciclando', '10 dias', '11 dias']);
  const standards = [10, 11].map(days => ({
    management_days: days, steps: [0, days - 2, days].map(day => ({ day, name: 'Etapa' })),
  }));
  app.seed(['not_cycling', 11, '2026-11-30', 'member-1', { standards, members: [{ id: 'member-1', full_name: 'Responsável' }] },
    0, false, '', 'request-1']);
  const tree = render();
  assert.equal(all(tree, node => node.type === 'li').length, 3);
  const form = all(tree, node => node.type === 'form')[0];
  await form.props.onSubmit({ preventDefault() {} });
  assert.equal(commands[0][0], 'start-protocol');
  assert.equal(commands[0][1].cycle_status, 'not_cycling');
  assert.equal(commands[0][1].management_days, 11);
  assert.equal('protocol' in commands[0][1], false);
});

test('guided launch allows switching procedures on the same animal until a request is in flight', () => {
  const herd = load('cattle/dairy/DairyHerd.tsx');
  const app = load('cattle/dairy/DairyLaunch.tsx', {
    './DairyHerd': { eligibleFor: herd.exports.eligibleFor },
    './dairyLabels': {
      localToday: () => '2026-11-30',
      actionLabel: action => action,
      actionHint: () => '',
      situationLabel: situation => situation,
    },
  });
  const cow = { id: 'a', identifier: 'A', farm: 'one', category: 'Vaca', situation: 'ready', dim: null, gestation_days: null };
  const context = { ...cow, actions: { items: ['start_protocol', 'mating', 'heat'] } };
  app.seed([[cow], context, 'start_protocol']);
  const actions = [];
  const props = {
    farm: 'one', refresh: 0, canWrite: true, locked: true, procedureForm: 'draft',
    onAction: (action, animal) => actions.push([action, animal.id]),
  };
  const render = extra => app.render('DairyLaunch', { ...props, ...extra });
  const action = (tree, name) => all(tree, node => node.props?.['data-procedure'] === name)[0];

  assert.equal(action(render(), 'start_protocol').props['aria-pressed'], true);
  const mating = action(render(), 'mating');
  assert.equal(mating.props.disabled, false);
  mating.props.onClick();
  assert.deepEqual(actions, [['mating', 'a']]);
  assert.equal(action(render(), 'mating').props['aria-pressed'], true);

  const heat = action(render({ proceduresLocked: true }), 'heat');
  assert.equal(heat.props.disabled, true);
  heat.props.onClick();
  assert.deepEqual(actions, [['mating', 'a']]);
});

test('the named protocol stage passes its schedule to the guided launch form', () => {
  const app = load('cattle/dairy/DairyLaunch.tsx', {
    './DairyHerd': { eligibleFor: () => true },
    './dairyLabels': { localToday: () => '2026-11-30', day: value => value, actionLabel: action => action,
      actionHint: () => '', situationLabel: value => value, stepLabel: step => step.title, stepWhen: step => step.date },
  });
  const cow = { id: 'a', identifier: 'A', farm: 'one', category: 'Vaca', situation: 'in_protocol', dim: null, gestation_days: null };
  const nextStep = { kind: 'protocol_step', step: 'step-2', date: '2026-11-30', title: 'Retirada do dispositivo (D8)' };
  app.seed([[cow], { ...cow, next_step: nextStep, actions: { primary: 'protocol_step', items: ['protocol_step', 'mating'] } }]);
  let selected;
  const props = { refresh: 0, canWrite: true, onAction: (action, animal) => { selected = { action, nextStep: animal.nextStep }; } };
  const tile = all(app.render('DairyLaunch', props), node => node.props?.['data-procedure'] === 'protocol_step')[0];
  assert.equal(all(tile, node => node.type === 'strong')[0].props.children, nextStep.title);
  tile.props.onClick();
  assert.deepEqual(selected, { action: 'protocol_step', nextStep });
  const form = { type: 'stage-test-form' };
  const panel = all(app.render('DairyLaunch', { ...props, procedureForm: form }), node => node.props?.['aria-labelledby'] === 'dairy-launch-2')[0];
  assert.equal(all(panel, node => node.type === 'stage-test-form').length, 1);
});

test('collective drafting can switch to another shared procedure for the same animals', () => {
  const herd = load('cattle/dairy/DairyHerd.tsx');
  const app = load('cattle/dairy/DairyLaunch.tsx', {
    './DairyHerd': { eligibleFor: herd.exports.eligibleFor },
    './dairyLabels': { localToday: () => '2026-11-30' },
  });
  const cow = { id: 'a', identifier: 'A', farm: 'one', category: 'Vaca', gender: 'F', is_lactating: true, reproductive_status: 'gestante' };
  app.seed([[cow, { ...cow, id: 'b' }], null, 'birth']);
  const choices = [];
  const render = () => app.render('DairyLaunch', {
    farm: 'one', refresh: 0, canWrite: true, manager: true, locked: true, procedureForm: 'review',
    onGroup: (mode, animals) => { choices.push([mode, ...animals.map(animal => animal.id)]); },
  });
  const other = all(render(), node => node.type === 'button' && node.props?.['aria-pressed'] === false)[0];
  assert.equal(other.props.disabled, false);
  other.props.onClick();
  assert.deepEqual(choices, [['dry_off', 'a', 'b']]);
});

test('dairy launch tabs and farm selector remain usable with an open draft', () => {
  const app = load('cattle/dairy/DairyReproduction.tsx');
  const calls = [];
  const props = {
    farm: 'one', farms: [], initialTab: 'launch', initialPhase: 'all', preparing: false, submitting: false, launchForm: 'draft',
    onDiscardLaunch: () => calls.push('discard'),
    onNavigate: tab => calls.push(tab),
    onFarm: farm => calls.push(farm),
  };
  const render = extra => app.render('DairyReproduction', { ...props, ...extra });
  const browse = tree => all(tree, node => node.props?.role === 'tab' && node.props.children.includes('Consultar animais'))[0];
  const farm = tree => all(tree, node => node.type === 'select')[0];

  const editing = render();
  assert.equal(browse(editing).props.disabled, false);
  assert.equal(farm(editing).props.disabled, false);
  farm(editing).props.onChange({ target: { value: 'two' } });
  assert.deepEqual(calls, ['discard', 'two']);

  const sending = render({ submitting: true });
  assert.equal(browse(sending).props.disabled, true);
  browse(sending).props.onClick();
  assert.deepEqual(calls, ['discard', 'two']);

  browse(render()).props.onClick();
  assert.deepEqual(calls, ['discard', 'two', 'discard', 'herd']);
  assert.equal(all(render(), node => node.type === 'DairyLaunch').length, 0);
});

test('leaving a collective dairy launch closes the group draft', () => {
  const app = load('cattle/dairy/DairyReproduction.tsx');
  const render = () => app.render('DairyReproduction', {
    initialTab: 'launch', initialPhase: 'all', farm: 'one', farms: [],
    onNavigate() {}, onDiscardLaunch() {},
  });
  const find = (tree, name) => all(tree, node => node.type === name);
  const launch = find(render(), 'DairyLaunch')[0];
  launch.props.onGroup('mating', [{ id: 'a', identifier: 'A', farm: 'one' }, { id: 'b', identifier: 'B', farm: 'one' }]);
  assert.equal(find(render(), 'DairyLaunch')[0].props.procedureForm.type, 'DairyGroupProcedure');

  const summary = all(render(), node => node.props?.role === 'tab' && node.props.children.includes('Resumo'))[0];
  summary.props.onClick();
  assert.equal(find(render(), 'DairyGroupProcedure').length, 0);
});

test('dairy vaccination adds a row and submits each vaccine with its own dosage', async () => {
  const commands = [];
  const app = load('cattle/dairy/DairyVaccination.tsx', {
    './dairyLabels': { localToday: () => '2026-11-30' },
    '@/services/dairyReproductionService': {
      dairyVaccineDoseTypes: ['unica', 'reforco'],
      dairyReproduction: { vaccinate: async (...args) => commands.push(args) },
    },
  }, { crypto: { randomUUID: () => 'request-1' } });
  const props = {
    animal: { id: 'cow-1', farm: 'farm-1', identifier: '001' }, inline: true, onClose() {}, onSaved() {},
  };
  const render = () => app.render('DairyVaccination', props);
  const rows = tree => all(tree, node => node.type === 'fieldset');

  const initial = render();
  assert.equal(rows(initial).length, 1);
  all(initial, node => node.type === 'button' && [node.props.children].flat().includes('Adicionar vacina'))[0].props.onClick();
  assert.equal(rows(render()).length, 2);

  app.seed(['request-1', '2026-11-30', '', [
    { key: 0, vaccine: 'a', name: '', dose: '2.50', type: 'reforco' },
    { key: 1, vaccine: 'b', name: '', dose: '0.75', type: 'unica' },
  ]]);
  await all(render(), node => node.type === 'form')[0].props.onSubmit({ preventDefault() {} });
  assert.equal(commands.length, 1);
  assert.equal(commands[0][0], 'cow-1');
  assert.deepEqual(Array.from(commands[0][2].doses, row => [row.vaccine_item, row.dosage_ml, row.dose_type]),
    [['a', '2.50', 'reforco'], ['b', '0.75', 'unica']]);
});
