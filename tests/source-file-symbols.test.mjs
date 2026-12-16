import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import * as module from '../lib/source-symbol-map.mjs';
const doc=(relative,text)=>({kind:'code',root:'/project',path:'/project/'+relative,relative,text,hash:createHash('sha256').update(text).digest('hex')});
test('one-file symbols disclose unread unverified locations and public flags without bodies',()=>{
 const d=doc('main.ts','// 😀\r\nfunction hidden() {}\r\nexport function run(){\r\nreturn hidden();\r\n}');const before=JSON.stringify(d);
 assert.deepEqual(module.sourceFileSymbols(d),{rootId:'source',ranked:false,evidence:false,binding:'syntax-declarations',file:'main.ts',hash:d.hash,coverage:'unverified',symbols:[{name:'run',start:3,end:5,public:true,owner:null},{name:'hidden',start:2,end:2,public:false,owner:null}],truncated:false});assert.equal(JSON.stringify(d),before);
});
test('supported named callable syntax locations are listed',()=>{
 const r=module.sourceFileSymbols(doc('a.rs','pub fn run(){ fn nested(){} }\nfn helper(){}'));assert.deepEqual(r.symbols.map(s=>s.name),['run','nested','helper']);
 for(const [file,text]of[['a.py','def run(): pass'],['a.ts','const n=1;'],['bad.ts','function run( {']]){const out=module.sourceFileSymbols(doc(file,text));assert.deepEqual(out.symbols,[]);assert.equal(out.coverage,'unverified');assert.equal(out.truncated,false);}
});
test('known count and encoded byte omissions are flagged within exact limits',()=>{
 const d=doc('a.ts',Array.from({length:70},(_,i)=>`export function callable${i}(){}`).join('\n'));
 const exact=module.sourceFileSymbols(doc('a.ts',Array.from({length:64},(_,i)=>`function exact${i}(){}`).join('\n')),{maxBytes:24000});assert.equal(exact.symbols.length,64);assert.equal(exact.truncated,false);
 const full=module.sourceFileSymbols(d,{maxBytes:24000});assert.equal(full.symbols.length,64);assert.equal(full.truncated,true);
 for(const maxBytes of[384,512,3000]){const out=module.sourceFileSymbols(d,{maxBytes});assert.ok(out);assert.ok(Buffer.byteLength(JSON.stringify(out))<=maxBytes);assert.equal(out.truncated,true);}
 assert.equal(module.sourceFileSymbols(doc('x'.repeat(500)+'.ts','function run(){}'),{maxBytes:384}),null);
 for(const maxBytes of[383,24001,500.1,NaN,'500',true])assert.throws(()=>module.sourceFileSymbols(d,{maxBytes}),/budget/i);
});
test('invalid snapshots and excluded names fail closed',()=>{
 const a=doc('a.ts','function run(){}');for(const change of[{hash:'0'.repeat(64)},{kind:'wiki'},{symlink:true},{symbolicLink:true},{path:'/other/a.ts'},{root:'relative'}])assert.equal(module.sourceFileSymbols({...a,...change}),null);
 for(const file of['../a.ts','node_modules/a.ts','src/credentials.ts','.hidden/a.ts','target/a.rs'])assert.equal(module.sourceFileSymbols(doc(file,a.text)),null);
 assert.equal(module.sourceFileSymbols(null),null);
});

test('one-file inspection includes class and impl methods with syntax owner locations',()=>{
 for(const [file,text]of[['a.ts','class Scanner { public walk() { return 1; } }'],['a.rs','impl Scanner { pub fn walk(&self) {} }']]){
  const out=module.sourceFileSymbols(doc(file,text));assert.equal(out.symbols.length,1);assert.equal(out.symbols[0].name,'walk');assert.match(out.symbols[0].owner,/Scanner/);assert.equal(out.symbols[0].public,true);assert.equal(out.symbols[0].start,1);assert.equal(out.symbols[0].end,1);
 }
});
