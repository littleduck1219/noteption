import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {retrieveMemory} from '../lib/retrieval.mjs';
function fixture(t){
 const home=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'noteption-callees-')));t.after(()=>fs.rmSync(home,{recursive:true,force:true}));
 const source=path.join(home,'source'),storage=path.join(home,'knowledge'),wiki=path.join(storage,'Projects/X');
 for(const dir of[source,wiki,path.join(home,'.noteption')])fs.mkdirSync(dir,{recursive:true});
 fs.writeFileSync(path.join(home,'.noteption/config.json'),JSON.stringify({storage:{version:1,root:storage,kind:'directory',projectsRoot:'Projects',cheatsheetsRoot:'Cheatsheets',atlas:{enabled:false}}}));
 fs.writeFileSync(path.join(home,'.noteption/projects.json'),JSON.stringify([{id:'x',name:'X',projectPath:source,wikiRoot:wiki,storageRoot:storage,central:true}]));
 fs.writeFileSync(path.join(source,'caller.ts'),'export function listRecords(value) { return readRecords(value); }');
 const helper='export function readRecords(value) {\n if (value.length > 1234) throw new Error("size");\n return value;\n}';fs.writeFileSync(path.join(source,'shared.ts'),helper);
 return{home,source,helper,args:{home,projectPath:source,file:'caller.ts',query:'목록 계약',mode:'code',format:'numbered',budget:6000}};
}
test('focused lexical miss can navigate an unread helper definition without manufacturing evidence',t=>{
 const f=fixture(t),r=retrieveMemory({...f.args,callees:true});assert.equal(r.status,'MISS');assert.deepEqual(r.results,[]);
 assert.equal(r.calleeNavigation.evidence,false);assert.equal(r.calleeNavigation.ranked,false);assert.equal(r.calleeNavigation.rootId,'source');assert.equal(r.calleeNavigation.binding,'unresolved-syntax-candidates');
 const link=r.calleeNavigation.links.find(x=>x.symbol==='readRecords');assert.ok(link);assert.equal(link.from.file,'caller.ts');assert.equal(link.to.file,'shared.ts');assert.equal(link.to.hash,createHash('sha256').update(f.helper).digest('hex'));assert.equal(link.to.start,1);assert.equal(link.to.end,4);
 assert.equal(r.answerVerified,false);assert.ok(!JSON.stringify(r.calleeNavigation).includes('throw new Error'));assert.ok(Buffer.byteLength(JSON.stringify(r))<=6000);
});
test('callee lookup preserves the original ranked caller scope and ordinary focused lookup stays unchanged',t=>{
 const f=fixture(t),args={...f.args,symbol:'listRecords'};const normal=retrieveMemory(args),linked=retrieveMemory({...args,callees:true});
 assert.equal(normal.calleeNavigation,undefined);assert.equal(linked.status,'MATCH');assert.deepEqual(linked.results,normal.results);assert.ok(linked.calleeNavigation);
 assert.ok(linked.results.every(e=>e.path===path.join(f.source,'caller.ts')));
});
test('callee requests require a boolean and an exact source file',t=>{
 const f=fixture(t);assert.throws(()=>retrieveMemory({...f.args,file:undefined,callees:true}),/callees.*file|file.*callees/i);
 for(const callees of['true',1,null])assert.throws(()=>retrieveMemory({...f.args,callees}),/callees.*boolean/i);
});
test('focused callee navigation keeps existing source eligibility and ambiguity boundaries',t=>{
 const f=fixture(t);fs.writeFileSync(path.join(f.source,'other.ts'),'export function readRecords(value) { return value; }');
 assert.equal(retrieveMemory({...f.args,callees:true}).calleeNavigation,undefined);
 fs.unlinkSync(path.join(f.source,'other.ts'));fs.unlinkSync(path.join(f.source,'shared.ts'));fs.symlinkSync('/outside/shared.ts',path.join(f.source,'shared.ts'));
 assert.equal(retrieveMemory({...f.args,callees:true}).calleeNavigation,undefined);
});
test('whole encoded response budget and tight-budget original priority remain intact',t=>{
 const f=fixture(t);for(const budget of[1500,2400,6000]){const args={...f.args,symbol:'listRecords',budget};const normal=retrieveMemory(args),linked=retrieveMemory({...args,callees:true});assert.deepEqual(linked.results,normal.results);assert.ok(Buffer.byteLength(JSON.stringify(linked))<=budget);if(linked.calleeNavigation)assert.ok(Buffer.byteLength(JSON.stringify(linked.calleeNavigation))<=1024);}
});
test('retrieve CLI exposes the boolean flag and rejects it on other commands or duplicate flags',t=>{
 const f=fixture(t),cli=path.resolve('bin/noteption.mjs');
 const run=(args)=>spawnSync(process.execPath,[cli,...args],{cwd:f.source,encoding:'utf8',timeout:4000});
 const result=run(['retrieve','--home',f.home,'--project-path',f.source,'--file','caller.ts','--query','목록 계약','--callees']);assert.equal(result.status,0,result.stderr);assert.ok(JSON.parse(result.stdout).calleeNavigation);
 for(const args of[['query','--query','x','--callees'],['retrieve','--query','x','--file','caller.ts','--callees','--callees']]){const r=run(args);assert.notEqual(r.status,0);assert.match(r.stderr,/callees/i);}
});

test('explicit symbol inspects its whole declaration instead of unrelated early file calls',t=>{
 const f=fixture(t);const earlier=Array.from({length:14},(_,i)=>`function before${i}(){ unknown${i}(); }`).join('\n');
 fs.writeFileSync(path.join(f.source,'caller.ts'),earlier+'\nexport function listRecords(value){ return readRecords(value); }');
 const r=retrieveMemory({...f.args,symbol:'listRecords',callees:true});
 assert.ok(r.calleeNavigation?.links.some(x=>x.symbol==='readRecords'));assert.ok(r.calleeNavigation.links.every(x=>x.from.start>=15));
});

test('callee flag is rejected before unrelated command help or configuration dispatch',()=>{
 const cli=path.resolve('bin/noteption.mjs');
 for(const command of['setup','connect-project','record-issue','config']){
  const r=spawnSync(process.execPath,[cli,command,'--help','--callees'],{cwd:os.tmpdir(),encoding:'utf8',timeout:4000});
  assert.notEqual(r.status,0,command);assert.match(r.stderr,/callees.*only.*retrieve/i);
 }
});
test('map-only navigation does not invent call focus on a lexical miss or follow reference text',t=>{
 const f=fixture(t);const args={...f.args,file:undefined,projectMap:true};
 assert.equal(retrieveMemory(args).calleeNavigation,undefined);
 fs.writeFileSync(path.join(f.source,'contract.md'),'listRecords contract readRecords()');
 const r=retrieveMemory({...args,query:'contract',file:undefined});assert.equal(r.calleeNavigation,undefined);
});
test('map-only requests preserve ranked originals without implicit callee context',t=>{
 const f=fixture(t);
 for(const budget of[1500,2400,6000]){
  const args={...f.args,file:undefined,query:'listRecords',symbol:'listRecords',projectMap:true,budget};
  const off=retrieveMemory({...args,callees:false}),automatic=retrieveMemory(args);
  assert.equal(off.calleeNavigation,undefined);assert.equal(automatic.calleeNavigation,undefined);assert.equal(automatic.calleeSnapshots,undefined);assert.deepEqual(automatic.results,off.results);assert.deepEqual(automatic.sourceProjectMap,off.sourceProjectMap);assert.ok(Buffer.byteLength(JSON.stringify(automatic))<=budget);
 }
 assert.equal(retrieveMemory({...f.args,query:'listRecords',symbol:'listRecords'}).calleeNavigation,undefined);
 assert.equal(retrieveMemory({...f.args,file:undefined,query:'listRecords',symbol:'listRecords'}).calleeNavigation,undefined);
});

test('map-only metadata leaves Korean-only and overlong identifiers alone without warning or prefix focus',t=>{
 const f=fixture(t);fs.writeFileSync(path.join(f.source,'caller.ts'),'export function listRecords(value) {\n'+(' // long context\n'.repeat(240))+' return readRecords(value);\n}');
 for(const query of['목록 계약', 'listRecords'+'X'.repeat(140)]){
  const r=retrieveMemory({...f.args,file:undefined,query,projectMap:true,limit:1,budget:6000});
  assert.equal(r.calleeNavigation,undefined);assert.deepEqual(r.warnings,[]);
 }
});
