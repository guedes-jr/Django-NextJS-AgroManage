import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";

const frontend = path.join(import.meta.dirname, "..");
const require = createRequire(import.meta.url);
const source = fs.readFileSync(path.join(frontend, "src/components/veterinary/vetExport.ts"), "utf8");
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
});

async function render(brandPdf) {
  const exports = {};
  const opened = [];
  const logo = fs.readFileSync(path.join(frontend, "public/pwa-leaf-v2-192x192.png"));
  vm.runInNewContext(outputText, {
    exports, require, Uint8Array,
    fetch: async url => {
      assert.equal(brandPdf, true);
      assert.equal(url, "/pwa-leaf-v2-192x192.png");
      return new Response(logo);
    },
    window: { open: url => opened.push(url) },
  });
  await exports.printPdf({
    brandPdf, fileName: "relatorio_veterinario", title: "Fazenda Mais · Relatório de atendimentos",
    subtitle: ["Todos os períodos"], columns: ["Animal", "Procedimento", "Observação"],
    groups: [{ title: "Atendimentos", rows: Array.from({ length: 115 }, (_, i) => [String(i + 1), "Ultrassom", "Acompanhamento veterinário"]) }],
  });
  assert.equal(opened.length, 1);
  const response = await fetch(opened[0]);
  URL.revokeObjectURL(opened[0]);
  return Buffer.from(await response.arrayBuffer()).toString("latin1");
}

test("veterinary report PDF repeats the logo and clickable website on every page", async () => {
  const pdf = await render(true);
  const pages = pdf.match(/\/Type \/Page\b/g);
  assert.ok(pages.length > 1);
  assert.equal(pdf.match(/\/I\d+ Do/g)?.length, pages.length);
  assert.equal(pdf.match(/\/URI \(https:\/\/fazendamais\.com\)/g)?.length, pages.length);
});

test("other veterinary PDF exports keep their existing layout", async () => {
  const pdf = await render(undefined);
  assert.doesNotMatch(pdf, /\/Subtype \/Image|\/URI \(https:\/\/fazendamais\.com\)/);
});
