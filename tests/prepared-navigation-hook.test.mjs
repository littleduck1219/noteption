import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {buildPreparedNavigation,lookupPreparedNavigation,readSourceRange} from '../lib/retrieval.mjs';
import {promptEvidenceContext} from '../lib/hook-evidence.mjs';
function fixture(t){const base=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'noteption-nav-')));t.after(()=>fs.rmSync(base,{recursive:true,force:true}));const home=path.join(base,'home'),source=path.join(base,'source'),storage=path.join(base,'storage'),wiki=path.join(storage,'wiki');for(const d of [path.join(home,'.noteption'),source,wiki])fs.mkdirSync(d,{recursive:true});fs.writeFileSync(path.join(home,'.noteption/config.json'),JSON.stringify({storage:{version:1,kind:'directory',root:storage,projectsRoot:'Projects',cheatsheetsRoot:'Cheatsheets',atlas:{enabled:false}}}));fs.writeFileSync(path.join(source,'app.mjs'),'export function alphaThing() { return 1; }\n');for(let i=0;i<3;i++)fs.writeFileSync(path.join(source,'extra'+i+'.ts'),'export const value=1;\n');const row={id:'project',name:'Project',projectPath:source,storageRoot:storage,wikiRoot:wiki};const registry=path.join(home,'.noteption/projects.json');fs.writeFileSync(registry,JSON.stringify([row]));return {home,source,registry,row,args:{home,project:'project'},cache:()=>path.join(home,'.noteption/navigation',fs.readdirSync(path.join(home,'.noteption/navigation')).find(n=>n.endsWith('.json')))};}
const run=(f,projectMap=true,prompt='alphaThing')=>promptEvidenceContext({hook_event_name:'UserPromptSubmit',cwd:f.source,prompt},{home:f.home,cwd:f.source,actualHome:f.home,projectMap});
function withoutAutomaticIO(f,action){
 const originals={},attempts={cache:0,source:0,write:0};
 const writes=['writeFileSync','writeSync','renameSync','mkdirSync','unlinkSync','rmSync','fsyncSync'];
 for(const key of ['openSync','readFileSync',...writes]){
  originals[key]=fs[key];fs[key]=function(file,...args){
   if(writes.includes(key)){attempts.write++;throw Error('write/build forbidden');}
   if(typeof file==='string'&&file.includes('/navigation/')){attempts.cache++;throw Error('cache forbidden');}
   if(typeof file==='string'&&file.startsWith(f.source+path.sep)){attempts.source++;throw Error('source body forbidden');}
   return originals[key].call(this,file,...args);
  };
 }
 let out;try{out=action();}finally{Object.assign(fs,originals);}
 assert.deepEqual(attempts,{cache:0,source:0,write:0});return out;
}
test('prepared empty map is the exact seven-line path-only context without cache or source reads',t=>{
 const f=fixture(t),baseline=run(f);buildPreparedNavigation(f.args);
 assert.equal(withoutAutomaticIO(f,()=>run(f)),baseline);
 assert.equal(baseline.split('\n').length,7);assert.ok(Buffer.byteLength(baseline)<2400);
 assert.match(baseline,/Unread source paths/);assert.match(baseline,/--mode code/);
 assert.match(baseline,/Unknown file: navigation lookup --query <identifier-or-path> \(MCP source_navigation\)/);
 assert.match(baseline,/no cache: direct source search, no build/);
 assert.match(baseline,/Known file: symbols --file <path>; source-read --file <path> --start N --end N \[--expected-hash <hash>\]/);
 assert.doesNotMatch(baseline,/Per part, state inputs\/domains/);assert.match(baseline,/Knowledge roots relative to source root/);
 assert.doesNotMatch(baseline,/Unread cached declarations|return 1/);
});
test('missing malformed foreign and unmatched caches are ignored without opening them',t=>{
 const f=fixture(t),baseline=run(f);assert.equal(withoutAutomaticIO(f,()=>run(f)),baseline);
 for(const mutate of [()=>'{',s=>{const x=JSON.parse(s);x.identity.projectId='foreign';return JSON.stringify(x);},s=>s]){
  buildPreparedNavigation(f.args);fs.writeFileSync(f.cache(),mutate(fs.readFileSync(f.cache(),'utf8')));
  assert.equal(withoutAutomaticIO(f,()=>run(f)),baseline);assert.equal(withoutAutomaticIO(f,()=>run(f,true,'unmatchable')),baseline);
 }
});
test('default and nonempty contexts remain byte identical after preparation',t=>{
 const f=fixture(t),before=run(f,false);buildPreparedNavigation(f.args);assert.equal(run(f,false),before);
 fs.writeFileSync(path.join(f.row.wikiRoot,'note.md'),'# alphaThing\nKnowledge alphaThing.\n');
 const withCache=run(f);fs.unlinkSync(f.cache());assert.equal(run(f),withCache);
});
test('explicit prepared API and CLI lookups remain available before and after hook and stale reads reject',t=>{
 const f=fixture(t);buildPreparedNavigation(f.args);
 const before=lookupPreparedNavigation({...f.args,query:'alphaThing'});
 const cli=()=>{const result=spawnSync(process.execPath,[fileURLToPath(new URL('../bin/noteption.mjs',import.meta.url)),'navigation','lookup','--home',f.home,'--project','project','--query','alphaThing'],{encoding:'utf8'});assert.equal(result.status,0,result.stderr);return JSON.parse(result.stdout);};
 const cliBefore=cli();withoutAutomaticIO(f,()=>run(f));assert.deepEqual(lookupPreparedNavigation({...f.args,query:'alphaThing'}),before);assert.deepEqual(cli(),cliBefore);
 assert.equal(before.evidence,false);assert.equal(before.snapshot,true);assert.equal(before.answerVerified,false);assert.equal(before.coverage,'unverified');
 const hash=before.files[0].hash;readSourceRange({...f.args,file:'app.mjs',start:1,end:1,expectedHash:hash});
 fs.writeFileSync(path.join(f.source,'app.mjs'),'export function alphaThing() { return 2; }\n');
 withoutAutomaticIO(f,()=>run(f));assert.throws(()=>readSourceRange({...f.args,file:'app.mjs',start:1,end:1,expectedHash:hash}));
});
test('TS and Rust owners remain available only through explicit prepared lookup',t=>{
 const f=fixture(t);fs.writeFileSync(path.join(f.source,'owners.ts'),'export class Alpha { alphaThing() { return 7; } }\n');fs.writeFileSync(path.join(f.source,'owners.rs'),'struct Alpha;\nimpl Alpha { fn alphaThing(&self) {} }\n');
 const baseline=run(f);buildPreparedNavigation(f.args);assert.equal(withoutAutomaticIO(f,()=>run(f)),baseline);
 const nav=lookupPreparedNavigation({...f.args,query:'alphaThing'});assert.ok(nav.files.some(file=>file.symbols.some(s=>s.owner)));
 for(const file of nav.files){assert.match(file.hash,/^[a-f0-9]{64}$/);for(const symbol of file.symbols){assert.ok(symbol.start>=1);assert.ok(symbol.end>=symbol.start);}}
});
test('long Unicode paths retain exact bounded path map after preparation',t=>{
 const f=fixture(t),dir='한'.repeat(60);fs.mkdirSync(path.join(f.source,dir));fs.writeFileSync(path.join(f.source,dir,'alphaThing.ts'),Array.from({length:30},(_,i)=>`export function alphaThing${i}() { return ${i}; }`).join('\n'));
 const baseline=run(f);buildPreparedNavigation(f.args);assert.equal(withoutAutomaticIO(f,()=>run(f)),baseline);assert.ok(Buffer.byteLength(baseline)<2400);assert.equal(baseline.split('\n').length,7);assert.doesNotMatch(baseline,/Unread cached declarations/);assert.match(baseline,/navigation lookup/);assert.match(baseline,/--expected-hash <hash>/);assert.match(baseline,/Knowledge roots relative to source root/);assert.doesNotMatch(baseline,/Per part, state inputs\/domains/);
});
test('symlink cache and changed registration retain exact path map without opening cache',t=>{
 for(const mode of ['symlink','registration']){const f=fixture(t),baseline=run(f);buildPreparedNavigation(f.args);
  if(mode==='symlink'){const cache=f.cache();fs.renameSync(cache,cache+'.real');fs.symlinkSync(cache+'.real',cache);}else fs.writeFileSync(f.registry,JSON.stringify([{...f.row,id:'changed'}]));
  assert.equal(withoutAutomaticIO(f,()=>run(f)),baseline);
 }
});
test('small source corpus retains its existing original flow',t=>{const f=fixture(t);fs.unlinkSync(path.join(f.source,'extra0.ts'));const before=run(f);buildPreparedNavigation(f.args);assert.equal(run(f),before);});

test('uncertain knowledge scan preserves prior context and never opens prepared cache',t=>{
 const f=fixture(t),readdir=fs.readdirSync,opendir=fs.opendirSync,open=fs.openSync;let scans=0,cacheAttempts=0;
 const uncertain=()=>{fs.opendirSync=function(file,...args){if(file===f.row.wikiRoot){scans++;throw Error('injected unavailable knowledge scan');}return opendir.call(this,file,...args);};fs.readdirSync=function(file,...args){if(file===f.row.wikiRoot){scans++;throw Error('injected unavailable knowledge scan');}return readdir.call(this,file,...args);};fs.openSync=function(file,...args){if(typeof file==='string'&&file.includes('/navigation/')){cacheAttempts++;throw Error('cache forbidden');}return open.call(this,file,...args);};try{return run(f);}finally{fs.readdirSync=readdir;fs.opendirSync=opendir;fs.openSync=open;}};
 const baseline=uncertain();buildPreparedNavigation(f.args);assert.equal(uncertain(),baseline);assert.ok(scans>=2);assert.equal(cacheAttempts,0);
});
