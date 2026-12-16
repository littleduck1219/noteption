import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const obsolete = ['ai', 'os', 'wiki'].join('-');
function scan(file) {
  if (fs.statSync(file).isDirectory()) {
    if (['node_modules','target','dist','gen'].includes(path.basename(file))) return;
    for (const child of fs.readdirSync(file)) scan(path.join(file, child));
  } else {
    assert.ok(!path.relative(root,file).includes(obsolete), `obsolete filename: ${file}`);
    if (/\.(mjs|js|ts|tsx|mts|rs|json|toml|yaml|md|html|sh|lock)$/.test(file)) {
      assert.ok(!fs.readFileSync(file,'utf8').toLowerCase().includes(obsolete), `obsolete content: ${file}`);
    }
  }
}
test('owned source and documentation use only the current product identity', () => {
  for (const entry of ['bin','lib','scripts','hooks','commands','skills','tests','docs','desktop','.codex-plugin','.claude-plugin','.agents/plugins','README.md','AGENTS.md','package.json','plugin.yaml']) scan(path.join(root,entry));
});
