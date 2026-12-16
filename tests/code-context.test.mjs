import test from 'node:test';
import assert from 'node:assert/strict';
import { codeContextChunks, completeCodeChunk } from '../lib/code-context.mjs';
const doc=(text,relative='src/work.ts')=>({kind:'code',path:'/project/'+relative,relative,title:relative,text,hash:'x',root:'/project'});
test('syntax contexts expose declarations and direct syntactic calls with owners',()=>{
 const d=doc('export function target(v:number) { return v+1; }\nexport function caller() { return target(2); }\nconst text = "target(3)";\n// target(4)\n');
 const chunks=codeContextChunks(d,{query:'target 선언 호출'});assert.ok(chunks.some(c=>c.context.relation==='declaration'&&c.text.includes('export function target')));const call=chunks.find(c=>c.context.relation==='call');assert.equal(call.context.owner,'caller');assert.ok(call.text.includes('function caller'));assert.equal(chunks.filter(c=>c.context.relation==='call').length,1);assert.ok(chunks.every(c=>d.text.slice(c.from,c.to)===c.text));
});
test('arrow functions and methods have containing syntax ranges; unsupported or invalid code stays lexical',()=>{
 const d=doc('const target = (x:number) => x*2;\nclass Example { run() { return target(3); } }');const chunks=codeContextChunks(d,{query:'target'});assert.ok(chunks.some(c=>c.context.relation==='call'&&c.context.owner==='Example.run'));
 assert.deepEqual(codeContextChunks(doc('def target(): pass','src/main.py'),{query:'target'}),[]);
 assert.deepEqual(codeContextChunks(doc('export function target( {'),{query:'target'}),[]);
});
test('large functions return a bounded excerpt and declare that the syntax range is partial',()=>{
 const d=doc('export function target() {\n'+('const x = 1;\n').repeat(500)+'}\n');const [c]=codeContextChunks(d,{query:'target',maxBytes:900});assert.ok(Buffer.byteLength(c.text)<=900);assert.equal(c.context.complete,false);assert.ok(c.context.end>c.end);assert.equal(d.text.slice(c.from,c.to),c.text);
});
test('mutated snapshots do not reuse stale syntax and shadowed calls remain unresolved',()=>{
 const d=doc('function target() { return 1; }\nfunction caller(target:any) { return target(); }');const first=codeContextChunks(d,{query:'target'});assert.ok(first.some(c=>c.context.relation==='call'&&c.context.resolution.includes('not resolved')));
 d.text='function changed() { return 2; }';assert.deepEqual(codeContextChunks(d,{query:'target'}),[]);assert.ok(codeContextChunks(d,{query:'changed'}).some(c=>c.context.symbol==='changed'));
});
test('a clipped call context never runs past its enclosing function',()=>{
 const d=doc('function target() {}\nfunction caller() {\n'+('const padding = 1;\n').repeat(300)+'return target();\n}\nconst OUTSIDE = "must not enter call context";\n');const call=codeContextChunks(d,{query:'target',maxBytes:900}).find(c=>c.context.relation==='call');assert.ok(call);assert.ok(!call.text.includes('OUTSIDE'));assert.ok(call.end<=call.context.end);
});

test('lexical source excerpts expand to complete boundary functions without query identifiers',()=>{
 const d=doc('const prefix = 1;\nfunction saveSettings() {\n  const config = { enabled: true };\n  return config;\n}\nconst suffix = 2;\n');
 const from=d.text.indexOf('const config'),to=d.text.indexOf('return config')+6;
 const expanded=completeCodeChunk({doc:d,from,to,text:d.text.slice(from,to),start:3,end:4,heading:d.title});
 assert.ok(expanded.text.includes('function saveSettings()'));
 assert.ok(expanded.text.endsWith('}'));
 assert.equal(expanded.context.complete,true);
 assert.equal(d.text.slice(expanded.from,expanded.to),expanded.text);
 assert.ok(!expanded.text.includes('suffix'));
});
test('scope expansion preserves lexical evidence when unsupported, malformed or too large',()=>{
 for(const d of [doc('def target(): pass','main.py'),doc('function target( {'),doc('function target() {\n'+('const padding=1;\n').repeat(300)+'}')] ){
  const c={doc:d,from:0,to:Math.min(40,d.text.length),text:d.text.slice(0,40),start:1,end:2};
  assert.equal(completeCodeChunk(c),c);
 }
});

test('Rust contexts return full function definitions and syntactic callers with exact Unicode offsets',()=>{
 const d=doc('// 🦆 café\nfn target(value: &str) -> String {\n value.to_owned()\n}\nimpl Store { pub fn caller(&self) { target("한글"); } }\n','main.rs');
 const chunks=codeContextChunks(d,{symbol:'target'});
 const definition=chunks.find(c=>c.context.relation==='declaration');
 assert.ok(definition);assert.ok(definition.text.includes('value.to_owned()'));
 assert.equal(definition.context.analysis,'lezer-rust-syntax');
 const call=chunks.find(c=>c.context.relation==='call');assert.ok(call);
 assert.equal(call.context.owner,'Store.caller');assert.ok(call.text.includes('pub fn caller'));
 assert.ok(chunks.every(c=>d.text.slice(c.from,c.to)===c.text));
 assert.ok(chunks.every(c=>c.context.resolution.includes('not resolved')));
});
test('Rust strings, raw strings, comments and macro token trees do not invent calls',()=>{
 const d=doc('fn target() {}\nfn caller() { let a = r##"target() }"##; let b = "target()"; /* target() */ stringify!(target()); target(); }','main.rs');
 const calls=codeContextChunks(d,{symbol:'target'}).filter(c=>c.context.relation==='call');
 assert.equal(calls.length,1);assert.equal(calls[0].context.owner,'caller');
});
test('Rust lexical chunks complete small boundary functions and preserve large ones',()=>{
 const d=doc('fn target() {\n let enabled = true;\n assert!(enabled);\n}\n','main.rs');
 const from=d.text.indexOf('let enabled'),to=d.text.indexOf('assert!')+7;
 const c=completeCodeChunk({doc:d,from,to,text:d.text.slice(from,to)});
 assert.ok(c.text.startsWith('fn target()'));assert.ok(c.text.endsWith('}'));
 assert.equal(c.context.analysis,'lezer-rust-syntax');
 const large=doc('fn target() {\n'+('let padding = 1;\n').repeat(300)+'}\n','main.rs');
 const [partial]=codeContextChunks(large,{symbol:'target',maxBytes:900});
 assert.equal(partial.context.complete,false);assert.ok(Buffer.byteLength(partial.text)<=900);
});
test('Rust broken functions fall back and changed documents invalidate parsed scopes',()=>{
 const broken=doc('fn target( {','main.rs');assert.deepEqual(codeContextChunks(broken,{symbol:'target'}),[]);
 const d=doc('fn target() { 1; }','main.rs');assert.ok(codeContextChunks(d,{symbol:'target'}).length);
 d.text='fn changed() { 2; }';assert.deepEqual(codeContextChunks(d,{symbol:'target'}),[]);
 assert.ok(codeContextChunks(d,{symbol:'changed'}).length);
});

test('Rust parser recovery outside a valid function does not discard that function',()=>{
 const d=doc('fn broken( {\n}\nfn target() { let message = "ok"; }','main.rs');
 const chunks=codeContextChunks(d,{symbol:'target'});
 assert.ok(chunks.some(c=>c.context.relation==='declaration'&&c.text.includes('let message')));
});
test('Rust generic and qualified impl contexts identify the self type rather than the trait',()=>{
 for(const [head,expected] of [['impl<T> Store<T>','Store'],['impl module::Store','module::Store'],['impl<T> Trait for Store<T>','Store'],['impl<T> Trait for module::Store<T>','module::Store']]){
  const d=doc(head+' { fn target(&self) {} fn caller(&self) { self.target(); } }','main.rs');
  const chunks=codeContextChunks(d,{symbol:'target'});
  assert.equal(chunks.find(c=>c.context.relation==='declaration')?.context.owner,expected);
  assert.equal(chunks.find(c=>c.context.relation==='call')?.context.owner,expected+'.caller');
 }
});
