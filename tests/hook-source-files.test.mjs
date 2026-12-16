import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';

function fixture(t){
 const source=fs.mkdtempSync(path.join(os.tmpdir(),'noteption-file-hint-'));
 t.after(()=>fs.rmSync(source,{recursive:true,force:true}));return source;
}
function activation(source){
 const run=spawnSync(process.execPath,[path.resolve('hooks/noteption-prompt-submit.js')],{cwd:source,encoding:'utf8',env:{...process.env,PLUGIN_DATA:'file-navigation-test'}});
 assert.equal(run.status,0,run.stderr);return JSON.parse(run.stdout).hookSpecificOutput.additionalContext;
}
test('activation shows actual Rust file paths without preloading source or team bodies',t=>{
 const source=fixture(t);fs.mkdirSync(path.join(source,'src'));
 fs.writeFileSync(path.join(source,'Cargo.toml'),'PRIVATE_MANIFEST_BODY');
 fs.writeFileSync(path.join(source,'src/lib.rs'),'PRIVATE_SOURCE_BODY');
 fs.writeFileSync(path.join(source,'AGENTS.md'),'PRIVATE_TEAM_BODY');
 fs.writeFileSync(path.join(source,'.env'),'PRIVATE_ENV_BODY');
 fs.writeFileSync(path.join(source,'credentials.json'),'PRIVATE_CREDENTIAL_BODY');
 const context=activation(source);
 assert.match(context,/Source paths \(partial depth 2\)/);
 assert.ok(context.includes('src/lib.rs'));assert.ok(context.includes('Cargo.toml'));
 assert.match(context,/Root instruction snapshot/);assert.match(context,/found: AGENTS\.md/);
 assert.doesNotMatch(context,/PRIVATE_|credentials\.json|\.env/);
 assert.ok(Buffer.byteLength(context)<1800);
});
test('flat source roots receive file navigation and remain within the hook byte limit',t=>{
 const source=fixture(t);fs.writeFileSync(path.join(source,'package.json'),'{}');fs.writeFileSync(path.join(source,'app.ts'),'PRIVATE_APP_BODY');
 const context=activation(source);
 assert.match(context,/Source paths \(partial depth 2\)/);assert.ok(context.includes('app.ts'));
 assert.doesNotMatch(context,/PRIVATE_APP_BODY/);assert.ok(Buffer.byteLength(context)<1800);
});
