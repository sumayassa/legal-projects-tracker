// Loads lib.js (plain script) into a context and returns its functions, as n8n would see them.
const fs = require('fs'), path = require('path'), vm = require('vm');
module.exports = function load(extra = '') {
  const src = fs.readFileSync(path.join(__dirname, '..', 'lib.js'), 'utf8');
  const names = [...src.matchAll(/^(?:const|function)\s+([A-Za-z_$][\w$]*)/gm)].map((m) => m[1]);
  const ctx = vm.createContext({ Buffer, console });
  vm.runInContext(src + extra + `\n;({${names.join(',')}})`, ctx);
  return vm.runInContext(`({${names.join(',')}})`, ctx);
};
