const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const cache = new Map();
function loadMessages(file) {
  if (cache.has(file)) return cache.get(file);
  const exports = {};
  cache.set(file, exports);
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText, {
    exports,
    require(name) {
      if (!/^\.\/[a-zA-Z]+Messages$/.test(name)) throw new Error(`Unexpected locale dependency: ${name}`);
      return loadMessages(path.join(path.dirname(file), `${name}.ts`));
    },
  });
  return exports;
}
const exportsObject = loadMessages(path.join(__dirname, '../../src/lib/localeMessages.ts'));
module.exports = {
  ...exportsObject,
  useOrganizationLocale: () => ({ language: 'pt-BR', t: (key, values) => exportsObject.translateMessage('pt-BR', key, values) }),
  useOptionalOrganizationLocale: () => ({ language: 'pt-BR', t: (key, values) => exportsObject.translateMessage('pt-BR', key, values) }),
};
