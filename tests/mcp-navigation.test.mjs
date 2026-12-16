import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createReadOnlyTools} from '../lib/mcp-tools.mjs';
import {buildPreparedNavigation} from '../lib/retrieval.mjs';
function fixture(t){
 const base=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'noteption-mcp-navigation-')));t.after(()=>fs.rmSync(base,{recursive:true,force:true}));
 const home=path.join(base,'home'),source=path.join(base,'source'),storage=path.join(base,'storage'),wiki=path.join(storage,'Projects/P');
 for(const dir of [path.join(home,'.noteption'),source,wiki,path.join(storage,'Cheatsheets')])fs.mkdirSync(dir,{recursive:true});
 const row={id:'p',name:'P',projectPath:source,storageRoot:storage,wikiRoot:wiki,central:true},registry=path.join(home,'.noteption/projects.json');
 fs.writeFileSync(registry,JSON.stringify([row]));fs.writeFileSync(path.join(home,'.noteption/config.json'),JSON.stringify({storage:{version:1,root:storage,kind:'directory',projectsRoot:'Projects',cheatsheetsRoot:'Cheatsheets',atlas:{enabled:false}}}));
 fs.writeFileSync(path.join(wiki,'Runbook.md'),'# Backup\nSnapshot backup preserves data.\n');
 fs.writeFileSync(path.join(source,'app.mjs'),'export function alphaThing() { return "PRIVATE_BODY"; }\n');
 const args={home,project:'p'};
 return {home,source,registry,row,args,cache:()=>path.join(home,'.noteption/navigation',fs.readdirSync(path.join(home,'.noteption/navigation'))[0])};
}
function value(tools,args){const r=tools.callTool('source_navigation',args);assert.notEqual(r.isError,true,JSON.stringify(r));return JSON.parse(r.content[0].text);}
test('navigation catalog exposes only bounded query and budget and rejects authority overrides',t=>{
 const f=fixture(t),tools=createReadOnlyTools(f.args),tool=tools.listTools()[3];assert.equal(tool?.name,'source_navigation');assert.deepEqual(Object.keys(tool.inputSchema.properties),['query','budget']);assert.deepEqual(tool.inputSchema.properties.budget,{type:'integer',minimum:384,maximum:12000,default:4000});assert.equal(tool.annotations.readOnlyHint,true);
 for(const extra of [{home:f.home},{project:'p'},{projectPath:f.source},{file:'app.mjs'},{budget:383},{budget:12001},{budget:4000.5},{budget:'4000'},{query:''},{query:'x'.repeat(2049)}])assert.equal(tools.callTool('source_navigation',{query:'alpha',...extra}).isError,true);
});
test('navigation returns flat unread metadata through either fixed selector without source reads or writes',t=>{
 const f=fixture(t);buildPreparedNavigation(f.args);
 for(const binding of [f.args,{home:f.home,projectPath:f.source}]){
  const tools=createReadOnlyTools(binding),saved={};let bodies=0,writes=0;
  for(const key of ['readFileSync','openSync','writeFileSync','writeSync','mkdirSync','renameSync']){saved[key]=fs[key];fs[key]=function(file,...args){if(['writeFileSync','writeSync','mkdirSync','renameSync'].includes(key)){writes++;throw new Error('write forbidden');}if(typeof file==='string'&&file.startsWith(f.source+path.sep)){bodies++;throw new Error('body forbidden');}return saved[key].call(this,file,...args);};}
  try{const out=value(tools,{query:'alphaThing'});assert.equal(out.files[0].file,'app.mjs');assert.equal(out.snapshot,true);assert.equal(out.evidence,false);assert.equal(out.answerVerified,false);assert.equal(out.coverage,'unverified');assert.equal(Object.hasOwn(out,'engine'),false);assert.equal(JSON.stringify(out).includes('PRIVATE_BODY'),false);assert.ok(Buffer.byteLength(JSON.stringify(out))<=4000);}finally{Object.assign(fs,saved);}
  assert.equal(bodies,0);assert.equal(writes,0);
 }
});
test('missing preparation and knowledge-only registration keep memory retrieval available',t=>{
 for(const knowledgeOnly of [false,true]){const f=fixture(t);if(knowledgeOnly)fs.writeFileSync(f.registry,JSON.stringify([{...f.row,projectPath:undefined}]));const tools=createReadOnlyTools(f.args);assert.equal(tools.callTool('source_navigation',{query:'alpha'}).isError,true);const memory=tools.callTool('retrieve_evidence',{query:'Snapshot backup',mode:'knowledge'});assert.notEqual(memory.isError,true);assert.match(memory.content[0].text,/Snapshot backup/);assert.equal(fs.existsSync(path.join(f.home,'.noteption/navigation')),false);}
});
test('navigation fails closed for foreign identity and symlinked cache or source',t=>{
 for(const kind of ['identity','cache','parent','source','missing-source']){const f=fixture(t);buildPreparedNavigation(f.args);const tools=createReadOnlyTools(f.args);if(kind==='identity'){const p=f.cache(),cache=JSON.parse(fs.readFileSync(p,'utf8'));cache.identity.projectId='foreign';fs.writeFileSync(p,JSON.stringify(cache));}else if(kind==='missing-source')fs.unlinkSync(path.join(f.source,'app.mjs'));else{const target=kind==='cache'?f.cache():kind==='parent'?path.dirname(f.cache()):f.source;fs.renameSync(target,target+'.real');fs.symlinkSync(target+'.real',target);}assert.equal(tools.callTool('source_navigation',{query:'alphaThing'}).isError,true,kind);}
});
test('navigation rejects registry or source-root replacement during cache read',t=>{
 for(const kind of ['registry','root']){const f=fixture(t);buildPreparedNavigation(f.args);const tools=createReadOnlyTools(f.args),open=fs.openSync,read=fs.readSync;let cacheFd,changed=false;fs.openSync=function(file,...args){const fd=open.call(this,file,...args);if(file===f.cache())cacheFd=fd;return fd;};fs.readSync=function(fd,...args){const n=read.call(this,fd,...args);if(fd===cacheFd&&!changed){changed=true;if(kind==='registry')fs.writeFileSync(f.registry,JSON.stringify([{...f.row,wikiRoot:f.row.wikiRoot+'other'}]));else{fs.renameSync(f.source,f.source+'.old');fs.mkdirSync(f.source);fs.writeFileSync(path.join(f.source,'app.mjs'),'export function alphaThing() {}');}}return n;};try{assert.equal(tools.callTool('source_navigation',{query:'alphaThing'}).isError,true);assert.equal(changed,true);}finally{fs.openSync=open;fs.readSync=read;}}
});
test('Unicode navigation respects byte and count caps including the 4000-byte default',t=>{
 const f=fixture(t);for(let i=0;i<20;i++)fs.writeFileSync(path.join(f.source,`한글${i}.ts`),Array.from({length:70},(_,j)=>`export function alpha_${j}() {}`).join('\n'));buildPreparedNavigation(f.args);const tools=createReadOnlyTools(f.args);
 for(const budget of [384,1000,12000,undefined]){const out=value(tools,{query:'alpha',...(budget===undefined?{}:{budget})});assert.ok(Buffer.byteLength(JSON.stringify(out))<=(budget??4000));assert.ok(out.files.length<=16);assert.ok(out.files.reduce((n,f)=>n+f.symbols.length,0)<=64);assert.equal(out.truncated,true);}
});
test('stale navigation stays unread and its hash makes source_read reject changed body',t=>{
 const f=fixture(t);buildPreparedNavigation(f.args);const tools=createReadOnlyTools(f.args),out=value(tools,{query:'alphaThing'}),hash=out.files[0].hash;assert.notEqual(tools.callTool('source_read',{file:'app.mjs',start:1,end:1,expectedHash:hash}).isError,true);fs.writeFileSync(path.join(f.source,'app.mjs'),'export function alphaThing() { return 9; }\n');assert.equal(value(tools,{query:'alphaThing'}).files[0].hash,hash);assert.equal(tools.callTool('source_read',{file:'app.mjs',start:1,end:1,expectedHash:hash}).isError,true);
});
