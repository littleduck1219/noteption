import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {retrieveMemory} from '../lib/retrieval.mjs';
function fixture(t){
 const home=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'noteption-call-context-')));t.after(()=>fs.rmSync(home,{recursive:true,force:true}));
 const source=path.join(home,'source'),wiki=path.join(home,'notes');for(const p of[source,wiki,path.join(home,'.noteption')])fs.mkdirSync(p,{recursive:true});
 fs.writeFileSync(path.join(home,'.noteption/config.json'),JSON.stringify({storage:{version:1,root:home,kind:'directory',projectsRoot:'notes',cheatsheetsRoot:'Cheatsheets',atlas:{enabled:false}}}));
 fs.writeFileSync(path.join(home,'.noteption/projects.json'),JSON.stringify([{id:'x',name:'X',projectPath:source,wikiRoot:wiki,storageRoot:home,central:true}]));
 fs.writeFileSync(path.join(source,'caller.ts'),'export function listRecords(value) { return readRecords(value); }\n');
 const helper='const BYTE_CAP = 1234;\r\nexport function readRecords(value) { return readText(value); }\r\nfunction readText(value) {\r\n if (value.length > BYTE_CAP) throw new Error("size");\r\n return value;\r\n}\r\n';fs.writeFileSync(path.join(source,'shared.ts'),helper);
 return {home,source,helper,args:{home,projectPath:source,file:'caller.ts',symbol:'listRecords',query:'listRecords',mode:'code',format:'numbered',budget:6000}};
}
test('focused callee lookup returns compact original helper and constant bodies without changing ranked results',t=>{
 const f=fixture(t),normal=retrieveMemory(f.args),result=retrieveMemory({...f.args,callees:true});
 assert.deepEqual(result.results,normal.results);assert.equal(result.status,normal.status);assert.equal(result.answerVerified,false);
 const context=result.calleeSnapshots;assert.ok(context);assert.equal(context.ranked,false);assert.equal(context.lexicalMatch,false);assert.equal(context.binding,'unresolved-syntax-candidates');
 assert.ok(context.results.some(e=>e.heading==='readRecords'));assert.ok(context.results.some(e=>e.heading==='readText'));assert.ok(context.results.some(e=>e.heading==='BYTE_CAP'));
 for(const e of context.results){assert.equal(e.path,path.join(f.source,'shared.ts'));assert.equal(e.hash,createHash('sha256').update(f.helper).digest('hex'));assert.equal(e.rootId,'source');const raw=e.numberedText.split('\n').map((line,i)=>line===''&&i===e.numberedText.split('\n').length-1?'':line.slice((e.start+i+': ').length)).join('\n');assert.equal(raw,f.helper.slice(e.offsets.from,e.offsets.to));assert.equal(e.citationRange,`${e.start}-${e.end}`);}
 assert.ok(Buffer.byteLength(JSON.stringify(result))<=6000);
});
test('ordinary lookups do not preload helper bodies',t=>{
 const f=fixture(t);assert.equal(retrieveMemory(f.args).calleeSnapshots,undefined);assert.equal(retrieveMemory({...f.args,callees:false}).calleeSnapshots,undefined);
});
test('callee originals obey shared response bytes and never evict focused originals',t=>{
 const f=fixture(t);for(const budget of[1500,2400,6000]){const args={...f.args,budget},base=retrieveMemory(args),result=retrieveMemory({...args,callees:true});assert.deepEqual(result.results,base.results);assert.equal(result.status,base.status);assert.ok(Buffer.byteLength(JSON.stringify(result))<=budget);if(result.calleeSnapshots)assert.ok(result.calleeSnapshots.results.length<=6);}
});
test('unmatched file fallback and symlink helpers do not create helper originals',t=>{
 const f=fixture(t);assert.equal(retrieveMemory({...f.args,query:'unmatched',symbol:undefined,callees:true}).calleeSnapshots,undefined);
 fs.unlinkSync(path.join(f.source,'shared.ts'));fs.symlinkSync('/outside/shared.ts',path.join(f.source,'shared.ts'));assert.equal(retrieveMemory({...f.args,callees:true}).calleeSnapshots,undefined);
});
test('callees CLI supplies original snapshots in the existing numbered format',t=>{
 const f=fixture(t);const p=spawnSync(process.execPath,[path.resolve('bin/noteption.mjs'),'retrieve','--home',f.home,'--project-path',f.source,'--file','caller.ts','--symbol','listRecords','--query','listRecords','--callees','--format','numbered'],{cwd:f.source,encoding:'utf8',timeout:5000});assert.equal(p.status,0,p.stderr);assert.ok(JSON.parse(p.stdout).calleeSnapshots?.results.some(e=>e.numberedText?.includes('BYTE_CAP')));
});

test('explicit callable focus does not fill its budget with other functions from the same file',t=>{
 const f=fixture(t);fs.appendFileSync(path.join(f.source,'caller.ts'),'\nfunction unrelated(){ return "'+('unrelated policy detail '.repeat(70))+'"; }\n');
 const result=retrieveMemory({...f.args,query:'unrelated policy detail',callees:true});
 assert.ok(result.results.length);assert.ok(result.results.every(e=>e.context?.relation==='declaration'&&e.context.symbol==='listRecords'));
 assert.ok(result.calleeSnapshots?.results.some(e=>e.heading==='readText'));
 const ordinary=retrieveMemory({...f.args,query:'unrelated policy detail'});assert.ok(ordinary.results.some(e=>e.context?.symbol!=='listRecords'));
});
test('fitting helper originals take priority over optional duplicate callee locators',t=>{
 const f=fixture(t);let completeWithTightBudget=false;
 for(let budget=2000;budget<=6000;budget+=100){
  const r=retrieveMemory({...f.args,callees:true,budget});assert.ok(Buffer.byteLength(JSON.stringify(r))<=budget);
  if(!r.calleeNavigation&&['readRecords','readText','BYTE_CAP'].every(name=>r.calleeSnapshots?.results.some(e=>e.heading===name)))completeWithTightBudget=true;
 }
 assert.equal(completeWithTightBudget,true);
});

test('JSON helper snapshots retain original Unicode CRLF text and UTF16 offsets',t=>{
 const f=fixture(t),raw='// 😀\r\n'+f.helper;fs.writeFileSync(path.join(f.source,'shared.ts'),raw);
 const r=retrieveMemory({...f.args,format:'json',callees:true});assert.ok(r.calleeSnapshots?.results.length);
 for(const e of r.calleeSnapshots.results){assert.equal(e.numberedText,undefined);assert.equal(e.text,raw.slice(e.offsets.from,e.offsets.to));assert.equal(e.offsets.unit,'utf16');assert.equal(e.hash,createHash('sha256').update(raw).digest('hex'));}
});
test('changed helper bytes are rejected before committing a callee snapshot bundle',t=>{
 const f=fixture(t),target=path.join(f.source,'shared.ts'),read=fs.readFileSync;let calls=0;
 fs.readFileSync=function(file,...rest){if(String(file)===target&&++calls===3)fs.writeFileSync(target,f.helper+'\n// external edit');return read.call(this,file,...rest);};
 let r;try{r=retrieveMemory({...f.args,callees:true});}finally{fs.readFileSync=read;}
 assert.equal(r.calleeSnapshots,undefined);assert.equal(r.truncated,true);assert.ok(r.warnings.some(w=>/context source changed/.test(w)));
});

test('an explicit missing or scalar symbol never falls back to unrelated whole-file calls',t=>{
 const f=fixture(t);fs.appendFileSync(path.join(f.source,'caller.ts'),'\nconst TOKEN = 1;\n');
 for(const symbol of['missing','TOKEN']){
  const r=retrieveMemory({...f.args,query:'listRecords',symbol,callees:true});
  assert.equal(r.calleeNavigation,undefined);assert.equal(r.calleeSnapshots,undefined);
 }
});
