import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createReadOnlyTools} from '../lib/mcp-tools.mjs';
import {readSourceRange} from '../lib/retrieval.mjs';

const CODE='SOURCE_RANGE_BUDGET_EXCEEDED';
function fixture(t,size=8000){
 const home=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'noteption-read-budget-')));t.after(()=>fs.rmSync(home,{recursive:true,force:true}));
 const source=path.join(home,'source'),registry=path.join(home,'.noteption/projects.json');fs.mkdirSync(source);fs.mkdirSync(path.dirname(registry));
 fs.writeFileSync(registry,JSON.stringify([{id:'p',name:'P',projectPath:source,storageRoot:path.join(home,'storage'),wikiRoot:path.join(home,'storage/wiki')}]));
 const file=path.join(source,'a.ts'),text='// '+ 'x'.repeat(size)+'\n';fs.writeFileSync(file,text);
 const args={file:'a.ts',start:1,end:1};return {home,source,registry,file,text,args,direct:{home,projectPath:source,...args},tools:createReadOnlyTools({home,projectPath:source})};
}
function metadata(result,budget){
 assert.equal(result.isError,true);assert.ok(Buffer.byteLength(JSON.stringify(result))<=budget);
 assert.equal(result.content.length,1);assert.equal(result.content[0].type,'text');
 const body=JSON.parse(result.content[0].text);assert.deepEqual(Object.keys(body),['error']);
 assert.deepEqual(Object.keys(body.error).sort(),['budget','code','maxBudget','requiredBytes','retry','suggestedBudget']);assert.equal(body.error.code,CODE);assert.equal(body.error.budget,budget);assert.equal(body.error.maxBudget,24000);return body.error;
}
function generic(result,f){
 assert.equal(result.isError,true);const text=JSON.stringify(result);assert.ok(!text.includes(CODE));assert.ok(!text.includes(f.home));assert.ok(!text.includes('requiredBytes'));assert.ok(!text.includes('xxxxx'));
}
test('MCP source_read advertises and uses 12000 default, direct API remains 6000',t=>{
 const f=fixture(t),catalog=f.tools.listTools().find(x=>x.name==='source_read');assert.equal(catalog.inputSchema.properties.budget.default,12000);
 const reply=f.tools.callTool('source_read',f.args);assert.notEqual(reply.isError,true);const body=JSON.parse(reply.content[0].text);assert.equal(body.results[0].numberedText,'1: '+f.text);assert.ok(Buffer.byteLength(JSON.stringify(body))>7000);assert.ok(Buffer.byteLength(JSON.stringify(body))<12000);
 assert.throws(()=>readSourceRange(f.direct),error=>error.code===CODE&&error.budget===6000);
});
test('explicit 6000 returns bounded actionable error and sufficient retry preserves full range',t=>{
 const f=fixture(t),error=metadata(f.tools.callTool('source_read',{...f.args,budget:6000}),6000);
 assert.ok(error.requiredBytes>6000&&error.requiredBytes<=12000);assert.equal(error.retry,'increase_budget');assert.ok(Number.isInteger(error.suggestedBudget)&&error.suggestedBudget>=error.requiredBytes&&error.suggestedBudget<=24000);
 const retry=f.tools.callTool('source_read',{...f.args,budget:error.suggestedBudget});assert.notEqual(retry.isError,true);assert.equal(JSON.parse(retry.content[0].text).results[0].numberedText,'1: '+f.text);
 assert.throws(()=>readSourceRange({...f.direct,budget:6000}),e=>e.code===CODE&&e.requiredBytes===error.requiredBytes&&e.budget===6000&&e.maxBudget===24000);
});
test('range beyond maximum suggests narrowing with no source text/path disclosure',t=>{
 const f=fixture(t,26000),error=metadata(f.tools.callTool('source_read',f.args),12000);
 assert.ok(error.requiredBytes>24000);assert.equal(error.retry,'narrow_range');assert.equal(error.suggestedBudget,null);
 const encoded=JSON.stringify(error);assert.ok(!encoded.includes(f.home));assert.ok(!encoded.includes('xxxxx'));
});
test('unsafe path, symlink, wrong hash and changed registry stay generic',t=>{
 const f=fixture(t);fs.symlinkSync(f.file,path.join(f.source,'link.ts'));
 for(const extra of [{file:'../a.ts'},{file:'link.ts'},{expectedHash:'0'.repeat(64)}])generic(f.tools.callTool('source_read',{...f.args,...extra,budget:6000}),f);
 fs.writeFileSync(f.registry,'[]');generic(f.tools.callTool('source_read',{...f.args,budget:6000}),f);
});
test('overflow waits for the source hash recheck before disclosing size',t=>{
 const f=fixture(t),read=fs.readFileSync;let reads=0;
 fs.readFileSync=function(file,...args){const value=read.call(this,file,...args);if(String(file)===f.file&&++reads===2)return typeof value==='string'?'changed':Buffer.from('changed');return value;};
 try{generic(f.tools.callTool('source_read',{...f.args,budget:6000}),f);assert.ok(reads>=2,'overflow must not skip second source read');}finally{fs.readFileSync=read;}
});
test('overflow waits for registration recheck and redacts registration changes',t=>{
 const f=fixture(t),read=fs.readFileSync;let reads=0;
 fs.readFileSync=function(file,...args){const value=read.call(this,file,...args);if(String(file)===f.file&&++reads===2)fs.writeFileSync(f.registry,'[]');return value;};
 try{generic(f.tools.callTool('source_read',{...f.args,budget:6000}),f);assert.ok(reads>=2);}finally{fs.readFileSync=read;}
});
test('forged prototype error and inaccessible error properties cannot disclose budget metadata',t=>{
 for(const hostile of [Object.create({code:CODE,budget:6000,requiredBytes:9999,maxBudget:24000}),new Proxy({},{get(){throw new Error('inaccessible');},getPrototypeOf(){throw new Error('inaccessible');}})]){
  const f=fixture(t),read=fs.readFileSync;
  fs.readFileSync=function(file,...args){if(String(file)===f.file)throw hostile;return read.call(this,file,...args);};
  try{assert.doesNotThrow(()=>generic(f.tools.callTool('source_read',{...f.args,budget:6000}),f));}finally{fs.readFileSync=read;}
 }
});
test('overflow metadata does not bypass the MCP pinned registry when selected project is unchanged',t=>{
 const f=fixture(t),read=fs.readFileSync;let reads=0;
 fs.readFileSync=function(file,...args){const value=read.call(this,file,...args);if(String(file)===f.file&&++reads===2){const rows=JSON.parse(read.call(this,f.registry,'utf8'));rows.push({id:'unrelated',name:'Other',projectPath:path.join(f.home,'other'),storageRoot:path.join(f.home,'storage'),wikiRoot:path.join(f.home,'storage/other')});fs.writeFileSync(f.registry,JSON.stringify(rows));}return value;};
 try{generic(f.tools.callTool('source_read',{...f.args,budget:6000}),f);assert.ok(reads>=2);}finally{fs.readFileSync=read;}
});
