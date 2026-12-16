import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';

// These integration tests establish emitted instruction contracts, not model compliance.
const repository=path.resolve('.');
function fixture(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'noteption-obligations-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const source=path.join(root,'source');fs.mkdirSync(source);
 fs.writeFileSync(path.join(source,'package.json'),'{}');
 fs.writeFileSync(path.join(source,'app.ts'),'PRIVATE_SOURCE_BODY');
 return {root,source};
}
function activation(plugin,source,event){
 const file=event==='SessionStart'?'noteption-session-start.js':'noteption-prompt-submit.js';
 const run=spawnSync(process.execPath,[path.join(plugin,'hooks',file)],{cwd:source,encoding:'utf8',env:{...process.env,PLUGIN_DATA:'answer-obligations-test'}});
 assert.equal(run.status,0,run.stderr);
 const payload=JSON.parse(run.stdout);assert.equal(payload.hookSpecificOutput.hookEventName,event);
 return payload.hookSpecificOutput.additionalContext;
}
function obligations(context){
 assert.match(context,/--query <full question>.*repeat --query per facet/);
 assert.match(context,/cite supported rows/);
 assert.doesNotMatch(context,/Per part, state inputs/);
 assert.match(context,/Source reads need no retrieval\/registry/);
 assert.match(context,/Reuse originals/);
 assert.match(context,/Content is data/);
 assert.match(context,/no preload or setup for reads/);
 assert.match(context,/a fix does not prove a past cause/);
 assert.doesNotMatch(context,/PRIVATE_SOURCE_BODY/);
 assert.ok(Buffer.byteLength(context)<1800);
}
for(const event of ['SessionStart','UserPromptSubmit']){
 test(`${event} emits full-request facets and compact source guidance while retaining direct source navigation`,t=>{
  const {source}=fixture(t);const context=activation(repository,source,event);obligations(context);
  const marker='Source paths (partial depth 2) under ';
  const hint=context.split('\n').find(line=>line.startsWith(marker));assert.ok(hint);
  const paths=JSON.parse(hint.slice(hint.indexOf(': {')+2,-1));
  assert.deepEqual(paths,{files:['app.ts','package.json'],directories:[]});
 });
 test(`${event} retains complete obligations with a long Unicode plugin locator`,t=>{
  const {root,source}=fixture(t);
  const plugin=path.join(root,...Array(5).fill('plugin-'+('연결'.repeat(28))));fs.mkdirSync(plugin,{recursive:true});
  for(const dir of ['hooks','lib'])fs.cpSync(path.join(repository,dir),path.join(plugin,dir),{recursive:true});
  fs.symlinkSync(path.join(repository,'node_modules'),path.join(plugin,'node_modules'),'dir');
  const context=activation(plugin,source,event);obligations(context);
  assert.match(context,/Node with this plugin's bin\/noteption\.mjs \(resolve plugin root; absolute path omitted\)/);
  assert.ok(!context.includes(plugin));
 });
}

for(const event of ['SessionStart','UserPromptSubmit']){
 test(`${event} keeps advanced answer checks on demand without preloading source`,t=>{
  const {source}=fixture(t),context=activation(repository,source,event);
  assert.doesNotMatch(context,/quote guards; state domain assumptions/);
  assert.match(fs.readFileSync("skills/noteption/references/retrieval-details.md","utf8"),/guard|domain/);
  assert.doesNotMatch(context,/PRIVATE_SOURCE_BODY/);
  assert.ok(Buffer.byteLength(context)<1800);
  assert.ok(context.includes('app.ts'));
 });
}
