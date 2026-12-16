import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as syntax from '../lib/code-context.mjs';
import {sourceCallContext} from '../lib/source-call-context.mjs';
import {readSourceRange} from '../lib/retrieval.mjs';
const doc=(relative,text)=>({kind:'code',root:'/project',path:'/project/'+relative,relative,text,hash:createHash('sha256').update(text).digest('hex')});
const focus=d=>{const from=d.text.indexOf('function run');return {doc:d,from,to:d.text.length,text:d.text.slice(from)};};
const lookup=d=>sourceCallContext({documents:[d],warnings:[],truncated:false},[focus(d)]);
const scalar=(d,name='LIMIT')=>syntax.codeTopLevelScalarSite(d,name);
function check(c){assert.equal(c.text,c.doc.text.slice(c.from,c.to));assert.equal(c.start,c.doc.text.slice(0,c.from).split('\n').length);assert.equal(c.end,c.doc.text.slice(0,c.to-1).split('\n').length);}

test('helper scalar originals retain const, let, var, exports and type declarations',()=>{
 for(const declaration of ['const LIMIT = 7;','let LIMIT: number = 7;','var LIMIT = 7;','export const LIMIT: number = 7;','declare let LIMIT: number;']){
  const d=doc('a.ts',declaration+'\nfunction run(){ return LIMIT; }'),out=lookup(d);
  assert.equal(out.chunks.length,1);assert.equal(out.chunks[0].text,declaration);assert.equal(out.truncated,false);check(out.chunks[0]);
 }
 const d=doc('a.js','export let LIMIT = 7;\nfunction run(){ return LIMIT; }');assert.equal(lookup(d).chunks[0].text,'export let LIMIT = 7;');
});
test('new full scalar selector leaves broad declaration inventory byte ranges unchanged',()=>{
 const d=doc('a.ts','export const LIMIT: number = 7;\nfunction run(){ return LIMIT; }');
 const before=syntax.codeDeclarationSites(d,['LIMIT']);assert.equal(d.text.slice(before[0].from,before[0].to),'LIMIT: number = 7');
 assert.equal(typeof syntax.codeTopLevelScalarSite,'function');const site=scalar(d);assert.equal(d.text.slice(site.from,site.to),'export const LIMIT: number = 7;');
 assert.deepEqual(syntax.codeDeclarationSites(d,['LIMIT']),before);
});
test('comma declarations keep the complete statement once without following initializer dependencies',()=>{
 const declaration='export const A = B, C = helper();',d=doc('a.ts',declaration+'\nconst B = 2;\nfunction helper(){ return 3; }\nfunction run(){ return A+C; }');
 const out=lookup(d);assert.equal(out.chunks.length,1);assert.equal(out.chunks[0].text,declaration);assert.equal(out.truncated,false);check(out.chunks[0]);
});
test('otherwise unique owner-null block, module and loop declarations are omitted as incomplete',()=>{
 for(const prefix of ['{ const LIMIT = 7; }','if (true) { var LIMIT = 7; }','namespace Values { export const LIMIT = 7; }','for (var LIMIT = 0; LIMIT < 1; LIMIT++) {}']){
  const d=doc('a.ts',prefix+'\nfunction run(){ return LIMIT; }'),out=lookup(d);
  assert.ok(out);assert.equal(out.truncated,true);assert.deepEqual(out.chunks,[]);
 }
});
test('property, callable and shadowed names do not qualify as top-level scalars',()=>{
 assert.equal(typeof syntax.codeTopLevelScalarSite,'function');
 for(const text of ['class Box { static LIMIT = 7; }','const LIMIT = () => 7;','const LIMIT = 7; function f(){ const LIMIT = 8; }','const box = { LIMIT: 7 };'])assert.equal(scalar(doc('a.ts',text)),null);
});
test('a large sibling initializer cannot be clipped away from its declaration statement',()=>{
 const d=doc('a.ts','const LIMIT = 7, UNUSED = "'+'x'.repeat(1600)+'";\nfunction run(){ return LIMIT; }'),out=lookup(d);
 assert.ok(out);assert.equal(out.truncated,true);assert.deepEqual(out.chunks,[]);
});
test('same-file scalar original limits still admit at most two complete statements',()=>{
 const d=doc('a.ts','const A = 1; let B = 2; var C = 3;\nfunction run(){ return A+B+C; }'),out=lookup(d);
 assert.equal(out.chunks.length,2);assert.equal(out.truncated,true);assert.deepEqual(out.chunks.map(c=>c.text),['const A = 1;','let B = 2;']);
});
test('BOM, Unicode and CRLF preserve exact UTF-16 original ranges and physical rows',()=>{
 const declaration='export const LIMIT: string = "😀한";',d=doc('a.ts','\uFEFF// 😀\r\n'+declaration+'\r\nfunction run(){ return LIMIT; }'),out=lookup(d),c=out.chunks[0];
 assert.equal(c.text,declaration);assert.equal(c.start,2);assert.equal(c.end,2);assert.equal(c.from,8);check(c);
});
test('Rust source-level const and static declarations retain visibility and mutability',()=>{
 assert.equal(typeof syntax.codeTopLevelScalarSite,'function');
 for(const declaration of ['pub const LIMIT: usize = 7;','pub(crate) static mut LIMIT: usize = 7;']){
  const d=doc('a.rs',declaration+'\nfn run(){ let n = LIMIT; }'),s=scalar(d);assert.ok(s);assert.equal(d.text.slice(s.from,s.to),declaration);
 }
 for(const prefix of ['mod inner { pub const LIMIT: usize = 7; }']){const d=doc('a.rs',prefix+'\nfn run(){ let n = LIMIT; }');assert.equal(scalar(d),null);const from=d.text.indexOf('fn run');const out=sourceCallContext({documents:[d],warnings:[],truncated:false},[{doc:d,from,to:d.text.length,text:d.text.slice(from)}]);assert.ok(out);assert.equal(out.truncated,true);assert.deepEqual(out.chunks,[]);}
});
test('one-hop API emits the complete scalar with matching source hash and numbered range',t=>{
 const home=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'noteption-v91-')));t.after(()=>fs.rmSync(home,{recursive:true,force:true}));
 const source=path.join(home,'source');fs.mkdirSync(source);fs.mkdirSync(path.join(home,'.noteption'));
 const body='export let LIMIT: number = 7;\nexport function run(){ return LIMIT; }\n';fs.writeFileSync(path.join(source,'a.ts'),body);
 fs.writeFileSync(path.join(home,'.noteption/projects.json'),JSON.stringify([{id:'p',name:'p',projectPath:source,storageRoot:path.join(home,'storage'),wikiRoot:path.join(home,'storage/wiki')}]));
 const args={home,projectPath:source,file:'a.ts',budget:12000},out=readSourceRange({...args,symbol:'run',callees:true}),c=out.calleeSnapshots.results[0];
 assert.equal(c.numberedText,'1: export let LIMIT: number = 7;');assert.equal(c.hash,createHash('sha256').update(body).digest('hex'));assert.deepEqual(c.offsets,{unit:'utf16',from:0,to:29});assert.equal(c.citationRange,'1-1');assert.equal(out.answerVerified,false);assert.ok(out.requirements.includes('callee-context-incomplete'));
 const rows=readSourceRange({...args,start:1,end:1});assert.equal(rows.engine,'source-range-v1');assert.equal(rows.results[0].numberedText,'1: export let LIMIT: number = 7;\n');assert.equal(rows.results[0].hash,c.hash);assert.deepEqual(rows.results[0].offsets,{unit:'utf16',from:0,to:30});
});

test('Rust file-level attribute wrappers retain cfg and visibility without evaluating them',()=>{
 for(const declaration of ['#[cfg(feature = "x")]\npub const LIMIT: usize = 7;','#[cfg(feature = "x")]\n#[allow(dead_code)]\npub(crate) static mut LIMIT: usize = 7;']){
  const d=doc('a.rs',declaration+'\nfn run(){ let n = LIMIT; }'),site=scalar(d);assert.ok(site);assert.equal(d.text.slice(site.from,site.to),declaration);
  const from=d.text.indexOf('fn run'),out=sourceCallContext({documents:[d],warnings:[],truncated:false},[{doc:d,from,to:d.text.length,text:d.text.slice(from)}]);assert.equal(out.chunks[0].text,declaration);assert.equal(out.truncated,false);check(out.chunks[0]);
 }
});

test('malformed Rust attribute syntax never yields a scalar original',()=>{assert.equal(scalar(doc('a.rs','#[cfg(]\npub const LIMIT: usize = 7;')),null);});
