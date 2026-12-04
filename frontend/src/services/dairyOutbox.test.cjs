const assert = require("node:assert/strict");
const fs = require("node:fs");
const test = require("node:test");
const vm = require("node:vm");
const ts = require("typescript");

function load(name, imports) {
  const exports = {};
  const source = fs.readFileSync(`${__dirname}/${name}.ts`, "utf8");
  vm.runInNewContext(ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText, { exports, atob, require: dependency => imports[dependency] });
  return exports;
}

function setup() {
  const storage = Object.create({
    getItem(key) { return Object.hasOwn(this, key) ? this[key] : null; },
    setItem(key, value) { this[key] = value; },
    removeItem(key) { delete this[key]; },
  });
  function login(user) {
    storage.setItem("user", JSON.stringify({ id: user }));
    storage.setItem("access_token", `jwt.${Buffer.from(JSON.stringify({ user_id: user })).toString("base64url")}.sig`);
  }
  login("owner");
  const scopeModule = load("dairyOutboxScope", {});
  const scope = scopeModule.dairyOutboxScope(storage, "org");
  const api = { post: async () => ({ data: {} }) };
  const service = load("dairyWorksheetService", { "./api": { default: api } });
  const outbox = load("dairyOutbox", {
    "./dairyWorksheetService": service, "./dairyOutboxScope": scopeModule,
    axios: { isAxiosError: error => !!error.response },
  });
  const command = { request_key: "key", farm: "farm", date: "2026-12-03", rows: [{ animal: "animal", morning: "12.5" }] };
  return { storage, login, scope, api, outbox, command };
}

test("reconnection sends the persisted command with its original key and removes it only after a matching receipt", async () => {
  const { storage, scope, api, outbox, command } = setup();
  outbox.queueDairy(storage, scope, command);
  api.post = async () => { throw new Error("offline"); };
  assert.equal((await outbox.sendDairyEntry(storage, scope, command)).status, "pending");
  const persisted = outbox.dairyEntries(storage, scope)[0].command;
  assert.deepEqual(JSON.stringify(persisted), JSON.stringify(command));
  api.post = async (url, payload, options) => {
    assert.equal(payload.request_key, command.request_key);
    assert.equal(options.dairyQueueScope, scope);
    return { data: { ...payload, request_key: "other" } };
  };
  assert.equal((await outbox.sendDairyEntry(storage, scope, persisted)).status, "pending");
  api.post = async () => ({ data: { ...command, saved: true, received_liters: "12.50", animals: 1 } });
  assert.equal((await outbox.sendDairyEntry(storage, scope, persisted)).status, "sent");
  assert.equal(outbox.dairyEntries(storage, scope).length, 0);
});

test("conflicting writes are retained for review and never sent under a different user", async () => {
  const { storage, login, scope, api, outbox, command } = setup();
  outbox.queueDairy(storage, scope, command);
  assert.throws(() => outbox.queueDairy(storage, scope, { ...command, request_key: "other" }), /pending_operation/);
  let calls = 0;
  api.post = async () => { calls++; throw { response: { status: 409 } }; };
  login("different");
  assert.equal((await outbox.sendDairyEntry(storage, scope, command)).status, "pending");
  assert.equal(calls, 0);
  login("owner");
  assert.equal((await outbox.sendDairyEntry(storage, scope, command)).status, "rejected");
  assert.equal(outbox.dairyEntries(storage, scope)[0].rejected, 409);
});
