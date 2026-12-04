const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const vm = require('node:vm');
const source = ts.transpileModule(fs.readFileSync(`${__dirname}/swineLaborService.ts`, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
function service(api = {}, cryptoApi = { randomUUID: () => "unique-id" }) {
  const exports = {};
  vm.runInNewContext(source, { exports, require: () => ({ default: api }), crypto: cryptoApi });
  return exports;
}
test('daily, hourly and monthly costs use people and the correct units', () => {
  const { calculateLaborTotal: total } = service();
  assert.equal(total('daily', 2, 5, 120), 1200);
  assert.equal(total('hourly', 2, 6, 15), 180);
  assert.equal(total('monthly', 2, 8, 2000), 4000);
  assert.equal(total('hourly', 1, 1.5, 15.25), 22.88);
  for (const args of [['daily', 0, 1, 120], ['hourly', 1, -2, 15], ['daily', 1.5, 1, 120], ['daily', 1, 1, Infinity]]) assert.equal(total(...args), 0);
});
test('saving sends the reviewed labor with a replay key to the server endpoint, without a batch', async () => {
  const calls = [];
  const api = { post: async (url, body) => { calls.push({ url, body }); return { data: {} }; } };
  const labor = { sector: 'Creche', worker: 'Equipe 1', activity: 'Limpeza', type: 'daily', people: 3, quantity: 2, rate: 100, observations: '' };
  await service(api).createSwineLabor('3f0c9c7e-1d2a-4b7f-9a55-2b8d4c1e6f70', '2026-10-02', labor);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, '/finance/transactions/swine-labor/');
  assert.equal(calls[0].body.request_key, '3f0c9c7e-1d2a-4b7f-9a55-2b8d4c1e6f70');
  assert.equal('animal_batch' in calls[0].body, false);
  assert.equal(calls[0].body.sector, 'Creche');
  await assert.rejects(service(api).createSwineLabor('k', '2026-10-02', { ...labor, rate: 0 }));
  assert.equal(calls.length, 1);
  assert.equal(service().readLaborDetails(JSON.stringify({ version: 1, labor })).type, 'daily');
  assert.equal(service().readLaborDetails('2 pessoas, 8 horas'), null);
});
test('history includes all pages and excludes cancelled or unrelated entries', async () => {
  const api = { get: async url => ({ data: url.includes('page=2') ? { results: [{ reference: 'LABOR-SWINE-2', status: 'paid' }], next: null } : { results: [{ reference: 'LABOR-SWINE-1', status: 'paid' }, { reference: 'LABOR-SWINE-3', status: 'cancelled' }, { reference: 'OTHER', status: 'paid' }], next: '/finance/transactions/?page=2' } }) };
  assert.equal((await service(api).getSwineLaborHistory()).length, 2);
});

test('replay keys are UUIDs even in browsers without crypto.randomUUID', () => {
  for (const cryptoApi of [{}, { getRandomValues: bytes => { bytes.fill(17); return bytes; } }]) {
    assert.match(service({}, cryptoApi).swineLaborEditKey(), /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
  }
});
test('save failures expose relevant API validation and permission messages', () => {
  const { laborSaveError } = service();
  assert.match(laborSaveError({ response: { status: 400, data: { amount: ['Valor inválido.'] } } }), /Valor: Valor inválido/);
  assert.match(laborSaveError({ response: { status: 403 } }), /permissão/);
  assert.match(laborSaveError(new Error('network')), /Tente novamente/);
});

test('shows the date validation from the API error envelope', () => {
  const { laborSaveError } = service();
  const error = { response: { status: 400, data: { error: { detail: { due_date: ['Sem animais na data.'] } } } } };
  assert.equal(laborSaveError(error), 'Data: Sem animais na data.');
});

test('edit and cancel use the dedicated labor actions', async () => {
  const calls = [];
  const { editSwineLabor, cancelSwineLabor } = service({
    post: async (url, body) => { calls.push({ url, body }); },
  });
  const labor = { sector: 'Engorda', activity: 'Limpeza', worker: 'Equipe', people: 2, quantity: 1, rate: 75, type: 'daily', observations: '' };
  await editSwineLabor('entry', 'request', '2026-11-23', labor);
  await cancelSwineLabor('entry');
  assert.deepEqual(calls.map(call => call.url), [
    '/finance/transactions/entry/swine-labor-edit/',
    '/finance/transactions/entry/swine-labor-cancel/',
  ]);
  assert.equal(calls[0].body.request_key, 'request');
});
