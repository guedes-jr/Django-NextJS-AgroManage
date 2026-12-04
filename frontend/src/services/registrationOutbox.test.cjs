const fs = require("node:fs");
const vm = require("node:vm");
const test = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const ts = require("typescript");

test("registration stays on the device until the API confirms the original key", async () => {
  const storage = Object.create({
    getItem(key) { return this[key] ?? null; },
    setItem(key, value) { this[key] = value; },
    removeItem(key) { delete this[key]; },
  });
  let available = false;
  const posts = [];
  let receipt = "";
  let weightReplay = false;
  const api = {
    get: async () => ({ data: available ? { version: 1 } : {} }),
    post: async (path, payload, config) => {
      posts.push([path, payload, config.headers["Idempotency-Key"]]);
      if (weightReplay) return { status: 200, data: { id: randomUUID(), replayed: true } };
      return { status: 201, headers: { "idempotency-key": receipt } };
    },
  };
  const exports = {};
  const source = fs.readFileSync(`${__dirname}/registrationOutbox.ts`, "utf8");
  vm.runInNewContext(ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText, {
    exports, crypto: { randomUUID }, navigator: { onLine: true }, Event,
    window: { localStorage: storage, dispatchEvent() {} },
    require: name => name === "./api" ? { default: api } : name === "axios"
      ? { isAxiosError: () => false } : { matchesDairyOutboxUser: (_, scope) => scope === "owner" },
  });
  const payload = [{ farm_id: "farm", batch_code: "L1" }];
  assert.equal(await exports.registerOrQueue("owner", "group", payload), "queued");
  assert.equal(posts.length, 0, "an older API must never receive an automatic retry");
  const [entry] = exports.registrationEntries(storage, "owner");
  available = true;
  assert.equal((await exports.sendRegistration(storage, "different", entry)).status, "queued");
  assert.equal(posts.length, 0);
  assert.equal((await exports.sendRegistration(storage, "owner", entry)).status, "queued");
  assert.equal(exports.registrationEntries(storage, "owner").length, 1);
  receipt = entry.key;
  assert.equal((await exports.sendRegistration(storage, "owner", entry)).status, "sent");
  assert.equal(posts.length, 2);
  assert.equal(JSON.stringify(posts[0]), JSON.stringify(posts[1]));
  assert.equal(posts[0][0], "/livestock/batches/bulk_create_batches/");
  assert.equal(exports.registrationEntries(storage, "owner").length, 0);
  weightReplay = true;
  const id = randomUUID();
  assert.equal(await exports.registerOrQueue("owner", "weight", { id, resource: "animals", weight_kg: "120", weighing_date: "2026-12-04" }), "sent");
  assert.equal(posts[2][0], `/livestock/cattle/animals/${id}/register-weight/`);
  assert.equal(posts[2][1].request_key, posts[2][2]);
  await assert.rejects(exports.registerOrQueue("owner", "weight", { id: "../other", resource: "animals" }), /invalid weighing target/);
});
