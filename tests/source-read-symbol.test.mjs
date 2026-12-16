import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {readSourceRange,buildPreparedNavigation} from '../lib/retrieval.mjs';
import {createReadOnlyTools} from '../lib/mcp-tools.mjs';
const text='const LIMIT = 4;\nfunction helper(n) { return n + LIMIT; }\nexport function calculate(n) {\n  if (n < 0) return 0;\n  return helper(n);\n}\n';
function fixture(t,body=text){
 const home=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'noteption-onehop-')));t.after(()=>fs.rmSync(home,{force:true,recursive:true}));
 const source=path.join(home,'source');fs.mkdirSync(source);fs.mkdirSync(path.join(home,'.noteption'));
 const registry=path.join(home,'.noteption/projects.json');fs.writeFileSync(registry,JSON.stringify([{id:'p',name:'Project',projectPath:source,storageRoot:path.join(home,'storage'),wikiRoot:path.join(home,'storage/wiki')}]));fs.writeFileSync(path.join(source,'a.ts'),body);
 return {home,source,registry,args:{home,projectPath:source},body};
}
function checkOriginal(row,body){
 assert.equal(row.hash,createHash('sha256').update(body).digest('hex'));
 const raw=body.slice(row.offsets.from,row.offsets.to),lines=raw.split('\n');
 assert.equal(row.numberedText,lines.map((s,i)=>i===lines.length-1&&s===''?'':`${row.start+i}: ${s}`).join('\n'));
 assert.equal(row.start,body.slice(0,row.offsets.from).split('\n').length);assert.equal(row.end,body.slice(0,row.offsets.to-1).split('\n').length);
}
test('known-file symbol returns full guarded declaration and bounded same-file helper/scalar originals in one call',t=>{
 const f=fixture(t),r=readSourceRange({...f.args,file:'a.ts',symbol:'calculate',callees:true,budget:12000});
 assert.equal(r.engine,'source-symbol-originals-v1');assert.equal(r.answerVerified,false);assert.equal(r.ranked,false);assert.equal(r.lexicalMatch,false);assert.equal(r.coverage,'unverified');
 assert.equal(r.results.length,1);assert.match(r.results[0].numberedText,/if \(n < 0\) return 0/);assert.match(r.results[0].numberedText,/return helper\(n\)/);
 assert.equal(r.contextScope,'same-file-syntax-candidates');assert.equal(r.binding,'unresolved-syntax-candidates');assert.ok(r.requirements.includes('callee-context-incomplete'));
 const all=[...r.results,...r.calleeSnapshots.results];assert.ok(all.some(x=>x.heading==='helper'));assert.ok(all.some(x=>x.heading==='LIMIT'));for(const row of all)checkOriginal(row,f.body);
 assert.ok(!fs.existsSync(path.join(f.home,'.noteption/navigation')));
});
test('callees false has no helper snapshots and explicit unresolved semantic scope',t=>{
 const f=fixture(t),r=readSourceRange({...f.args,file:'a.ts',symbol:'calculate'});assert.equal(r.calleeSnapshots,undefined);assert.equal(r.results.length,1);assert.equal(r.coverage,'unverified');assert.equal(r.binding,'unresolved-syntax-candidates');
});
test('prepared exact identifier reads selected file only and never unrelated source bodies',t=>{
 const f=fixture(t);fs.writeFileSync(path.join(f.source,'unrelated.ts'),'export function elsewhere() { return 9; }');buildPreparedNavigation(f.args);
 const read=fs.readFileSync,open=fs.openSync,readFd=fs.readSync,opened=[],bodyReads=[],fds=new Map();fs.readFileSync=function(file,...args){if(String(file).startsWith(f.source+'/'))bodyReads.push(String(file));return read.call(this,file,...args);};
 fs.openSync=function(file,...args){const fd=open.call(this,file,...args);if(String(file).startsWith(f.source+'/')){opened.push(String(file));fds.set(fd,String(file));}return fd;};
 fs.readSync=function(fd,...args){if(fds.has(fd))bodyReads.push(fds.get(fd));return readFd.call(this,fd,...args);};
 let r;try{r=readSourceRange({...f.args,symbol:'calculate',callees:true,budget:12000});}finally{fs.readFileSync=read;fs.openSync=open;fs.readSync=readFd;}
 assert.equal(r.results[0].relativePath,'a.ts');assert.ok(opened.length>=2);assert.ok(bodyReads.length>=2);assert.ok([...opened,...bodyReads].every(x=>x===path.join(f.source,'a.ts')));checkOriginal(r.results[0],f.body);
});
test('missing cache, ambiguous cached or local names, case mismatch and unsupported syntax fail closed',t=>{
 const f=fixture(t);assert.throws(()=>readSourceRange({...f.args,symbol:'calculate'}));assert.ok(!fs.existsSync(path.join(f.home,'.noteption/navigation')));
 for(const symbol of ['Calculate','LIMIT','missing'])assert.throws(()=>readSourceRange({...f.args,file:'a.ts',symbol}));
 fs.writeFileSync(path.join(f.source,'b.ts'),'export function calculate() { return 2; }');buildPreparedNavigation(f.args);assert.throws(()=>readSourceRange({...f.args,symbol:'calculate'}));
 fs.writeFileSync(path.join(f.source,'a.ts'),text+'function calculate() { return 3; }');assert.throws(()=>readSourceRange({...f.args,file:'a.ts',symbol:'calculate'}));
 fs.writeFileSync(path.join(f.source,'a.py'),'def calculate():\n  return 1\n');assert.throws(()=>readSourceRange({...f.args,file:'a.py',symbol:'calculate'}));
});
test('cache staleness, expectedHash mismatch and source symlink reject',t=>{
 const f=fixture(t);buildPreparedNavigation(f.args);fs.appendFileSync(path.join(f.source,'a.ts'),'// changed\n');assert.throws(()=>readSourceRange({...f.args,symbol:'calculate'}));
 assert.throws(()=>readSourceRange({...f.args,file:'a.ts',symbol:'calculate',expectedHash:'0'.repeat(64)}));fs.symlinkSync(path.join(f.source,'a.ts'),path.join(f.source,'link.ts'));assert.throws(()=>readSourceRange({...f.args,file:'link.ts',symbol:'calculate'}));
});
test('selector mixtures and invalid identifiers/callees reject',t=>{
 const f=fixture(t);for(const extra of [{symbol:'calculate',start:1,end:2},{symbol:'calculate',start:1},{symbol:'x.y'},{symbol:''},{symbol:'한글'},{symbol:'x'.repeat(129)},{symbol:'calculate',callees:1},{start:1,end:2,callees:true},{symbol:'calculate',query:'x'}])assert.throws(()=>readSourceRange({...f.args,file:'a.ts',...extra}));
});
test('Unicode and escaped originals use exact byte budget; full primary never clipped',t=>{
 const f=fixture(t,'export function calculate() { return "😀한\\n'+'é'.repeat(2100)+'"; }\n');
 const r=readSourceRange({...f.args,file:'a.ts',symbol:'calculate',budget:12000});checkOriginal(r.results[0],f.body);assert.ok(Buffer.byteLength(JSON.stringify(r))<=12000);assert.throws(()=>readSourceRange({...f.args,file:'a.ts',symbol:'calculate',budget:1500}));
});
test('MCP still has four tools and accepts symbol mode; malformed selector has no originals',t=>{
 const f=fixture(t),tools=createReadOnlyTools(f.args);assert.equal(tools.listTools().length,4);const schema=tools.listTools().find(x=>x.name==='source_read').inputSchema;assert.equal(schema.properties.symbol.type,'string');assert.ok(schema.oneOf);for(const name of ['calculate','assert_1','$x'])assert.ok(new RegExp(schema.properties.symbol.pattern).test(name));for(const name of ['x.y','한글','1x'])assert.ok(!new RegExp(schema.properties.symbol.pattern).test(name));
 const r=tools.callTool('source_read',{file:'a.ts',symbol:'calculate',callees:true});assert.notEqual(r.isError,true);assert.equal(JSON.parse(r.content[0].text).results.length,1);
 assert.equal(tools.callTool('source_read',{file:'a.ts',symbol:'calculate',start:1,end:2}).isError,true);
});
test('CLI source-read symbol mode and flag validation',t=>{
 const f=fixture(t),cli=fileURLToPath(new URL('../bin/noteption.mjs',import.meta.url));const args=[cli,'source-read','--home',f.home,'--project-path',f.source,'--file','a.ts','--symbol','calculate','--callees'];
 const r=spawnSync(process.execPath,args,{encoding:'utf8'});assert.equal(r.status,0,r.stderr);assert.equal(JSON.parse(r.stdout).engine,'source-symbol-originals-v1');
 for(const flags of [['--callees'],['--symbol','calculate'],['--start','1','--end','2']]){const r=spawnSync(process.execPath,[...args,...flags],{encoding:'utf8'});assert.notEqual(r.status,0);assert.equal(r.stdout,'');}
});
test('selected source, registry and prepared cache replacements are rejected during read',t=>{
 for(const target of ['source','registry','cache']){
  const f=fixture(t);buildPreparedNavigation(f.args);const sourceFile=path.join(f.source,'a.ts'),cacheFile=path.join(f.home,'.noteption/navigation',fs.readdirSync(path.join(f.home,'.noteption/navigation'))[0]);
  const open=fs.openSync;let sourceOpens=0;fs.openSync=function(file,...args){if(String(file)===sourceFile&&++sourceOpens===2){const changed=target==='source'?sourceFile:target==='registry'?f.registry:cacheFile;const value=fs.readFileSync(changed);fs.renameSync(changed,changed+'.old');fs.writeFileSync(changed,value);}return open.call(this,file,...args);};
  try{assert.throws(()=>readSourceRange({...f.args,symbol:'calculate',callees:true,budget:12000}),target);}finally{fs.openSync=open;}
 }
});
test('registry and source-directory symlinks and malformed cache fail closed',t=>{
 const f=fixture(t);buildPreparedNavigation(f.args);const cacheFile=path.join(f.home,'.noteption/navigation',fs.readdirSync(path.join(f.home,'.noteption/navigation'))[0]);
 const cache=fs.readFileSync(cacheFile,'utf8');for(const mutate of [x=>{x.parserVersion='wrong';},x=>{x.truncated=true;},x=>{x.files[0].symbols.find(s=>s.name==='helper').owner='someOwner';}]){
  const x=JSON.parse(cache);mutate(x);fs.writeFileSync(cacheFile,JSON.stringify(x));assert.throws(()=>readSourceRange({...f.args,symbol:'helper'}));
 }
 fs.writeFileSync(cacheFile,cache);const original=fs.readFileSync(f.registry);fs.renameSync(f.registry,f.registry+'.old');fs.symlinkSync(f.registry+'.old',f.registry);assert.throws(()=>readSourceRange({...f.args,file:'a.ts',symbol:'calculate'}));
 fs.unlinkSync(f.registry);fs.writeFileSync(f.registry,original);fs.mkdirSync(path.join(f.source,'nested'));fs.symlinkSync(f.source,path.join(f.source,'nested/link'));assert.throws(()=>readSourceRange({...f.args,file:'nested/link/a.ts',symbol:'calculate'}));
});
test('helper omission is explicit while primary remains exact at encoded budget',t=>{
 const body='function helper(n) { return "'+'한'.repeat(400)+'" + n; }\nexport function calculate(n) { return helper(n); }\n',f=fixture(t,body);
 const full=readSourceRange({...f.args,file:'a.ts',symbol:'calculate',callees:true,budget:12000});assert.equal(full.calleeSnapshots.results.length,1);
 const small=readSourceRange({...f.args,file:'a.ts',symbol:'calculate',callees:true,budget:1500});assert.equal(small.calleeSnapshots.results.length,0);assert.equal(small.calleeSnapshots.truncated,true);assert.equal(small.truncated,true);assert.ok(small.requirements.includes('callee-context-incomplete'));checkOriginal(small.results[0],body);assert.ok(Buffer.byteLength(JSON.stringify(small))<=1500);
});
test('null local helper context still advertises unresolved dependencies and no completion certificate',t=>{
 const f=fixture(t,'export function calculate(n) { return imported(n); }\n'),r=readSourceRange({...f.args,file:'a.ts',symbol:'calculate',callees:true});assert.equal(r.calleeSnapshots.results.length,0);assert.ok(r.requirements.includes('callee-context-incomplete'));assert.equal(r.calleeSnapshots.indexPartial,true);assert.equal(r.answerVerified,false);
});
test('cached filename resolution validates current rows and rejects nested duplicate matches',t=>{
 const f=fixture(t);buildPreparedNavigation(f.args);const cacheFile=path.join(f.home,'.noteption/navigation',fs.readdirSync(path.join(f.home,'.noteption/navigation'))[0]),cache=JSON.parse(fs.readFileSync(cacheFile,'utf8'));
 const calculate=cache.files[0].symbols.find(x=>x.name==='calculate');calculate.start+=1;fs.writeFileSync(cacheFile,JSON.stringify(cache));assert.throws(()=>readSourceRange({...f.args,symbol:'calculate'}));
 fs.writeFileSync(path.join(f.source,'a.ts'),text+'function outer() { function calculate() { return 1; } return calculate(); }\n');assert.throws(()=>readSourceRange({...f.args,file:'a.ts',symbol:'calculate'}));
});
test('symbol mode rejects object methods, block declarations and module-local functions as top-level selectors',t=>{
 for(const body of ['const obj = { calculate(n) { return n; } };','if (true) { function calculate(n) { return n; } }','namespace Scope { export function calculate(n) { return n; } }']){
  const f=fixture(t,body);assert.throws(()=>readSourceRange({...f.args,file:'a.ts',symbol:'calculate'}));
 }
});
test('top-level arrow and Rust function retain complete exact source',t=>{
 for(const [name,body]of [['a.ts','export const calculate = (n) => { if (n < 0) return 0; return n; };'],['a.rs','pub fn calculate(n: i32) -> i32 { if n < 0 { return 0; } n }']]){
  const f=fixture(t);fs.writeFileSync(path.join(f.source,name),body);const r=readSourceRange({...f.args,file:name,symbol:'calculate'});checkOriginal(r.results[0],body);assert.equal(r.results[0].offsets.to,body.length);
 }
});
test('unknown-file symbol rejects inconsistent per-file truncated cache even if aggregate is false',t=>{
 const f=fixture(t);buildPreparedNavigation(f.args);const file=path.join(f.home,'.noteption/navigation',fs.readdirSync(path.join(f.home,'.noteption/navigation'))[0]);const cache=JSON.parse(fs.readFileSync(file,'utf8'));cache.truncated=false;cache.files[0].truncated=true;fs.writeFileSync(file,JSON.stringify(cache));assert.throws(()=>readSourceRange({...f.args,symbol:'calculate'}));
});
