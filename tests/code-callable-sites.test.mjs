import test from 'node:test';
import assert from 'node:assert/strict';
import * as context from '../lib/code-context.mjs';
const doc=(relative,text)=>({relative,text});
const sites=(d,options)=>context.codeCallableSites(d,options);
test('exports bounded public-first top-level TypeScript callable inventory',()=>{
 assert.equal(typeof context.codeCallableSites,'function');
 const d=doc('main.ts','function local() {}\nexport async function remote() {}\nexport const arrow = () => 1;\nconst expression = function inner() {};');
 const result=sites(d);assert.deepEqual(result.map(x=>[x.name,x.public]),[['remote',true],['arrow',true],['local',false],['expression',false]]);
 for(const x of result){assert.deepEqual(Object.keys(x),['name','from','to','public']);assert.ok(Number.isInteger(x.from)&&x.from>=0&&x.to>x.from&&x.to<=d.text.length);assert.match(d.text.slice(x.from,x.to),new RegExp(x.name));}
});
test('exported arrow/function expressions use variable binding and statement export modifiers',()=>{
 const d=doc('main.mjs','export const bound = function inner() {};\nexport default function visible() {}\nconst local = async () => {};');
 assert.deepEqual(sites(d).map(x=>[x.name,x.public]),[['bound',true],['visible',true],['local',false]]);
});
test('nested functions class/object methods block functions and namespaces are not file-level inventory',()=>{
 const d=doc('main.ts','function outer() { function nested() {} const arrow = () => {}; }\nclass Thing { method() {} field = () => {}; }\nconst object = { method() {} };\nif (true) { function block() {} }\nnamespace Group { export function inner() {} }');
 assert.deepEqual(sites(d).map(x=>x.name),['outer']);
});
test('Rust visibility is syntax-based and file-level functions precede private helpers',()=>{
 const d=doc('main.rs','fn local() {}\npub fn exposed() {}\npub(crate) async fn internal() {}\npub(in crate::scope) fn scoped() {}\nmod module { pub fn nested() {} }\nimpl Thing { pub fn method() {} }');
 assert.deepEqual(sites(d).map(x=>[x.name,x.public]),[['exposed',true],['internal',true],['scoped',true],['local',false]]);
});
test('comments strings macro definitions noncallables and unsupported files do not supply declarations',()=>{
 assert.deepEqual(sites(doc('main.rs','// pub fn invented() {}\nconst TEXT: &str = "pub fn fake() {}";\nmacro_rules! item { () => { pub fn generated() {} } }')),[]);
 assert.deepEqual(sites(doc('main.ts','const text = "export function fake() {}"; const scalar = 3;')),[]);
 for(const relative of ['main.py','notes.md'])assert.deepEqual(sites(doc(relative,'function fake() {}')),[]);
});
test('same-name different definitions and multi-arrow statement bindings remain distinct',()=>{
 const d=doc('main.ts','function repeated() {}\nfunction repeated() {}\nexport const first = () => 1, second = () => 2;');
 const out=sites(d);assert.deepEqual(out.map(x=>x.name),['first','second','repeated','repeated']);assert.notEqual(out[2].from,out[3].from);
});
test('maxSites validates strict bounds and applies after public-first sorting',()=>{
 const d=doc('main.ts','function local() {}\nexport function exposed() {}');
 assert.deepEqual(sites(d,{maxSites:1}).map(x=>x.name),['exposed']);
 for(const maxSites of [0,257,1.5,NaN,'2',null])assert.throws(()=>sites(d,{maxSites}),/1\.\.256|1.*256/);
});
test('Unicode CRLF offsets retain exact original ranges and invalid input fails closed',()=>{
 const d=doc('main.ts','// 😀 가\r\nexport function safe() { return "한글"; }\r\n');
 const [site]=sites(d);assert.equal(site.from,d.text.indexOf('export'));assert.equal(d.text.slice(site.from,site.to),'export function safe() { return "한글"; }');
 for(const invalid of [null,{},doc('main.ts','function broken( {'),doc('main.rs','fn broken( {')])assert.deepEqual(sites(invalid),[]);
});
test('non-ASCII and overlong declaration names do not leak partial identifiers',()=>{
 const name='a'.repeat(129);const d=doc('main.ts',`export function ${name}() {}\nexport function 함수() {}`);assert.deepEqual(sites(d),[]);
});
test('optional nested inventory returns syntax owners for methods and local functions only when requested',()=>{
 const d=doc('main.ts','export function run(){ function local(){} }\nclass Scanner { public walk() {} private stop(){} }');
 const nested=sites(d,{includeNested:true});assert.deepEqual(nested.map(s=>[s.name,s.owner,s.public]),[['run',null,true],['walk','Scanner',true],['local','run',false],['stop','Scanner',false]]);
 for(const site of nested)assert.match(d.text.slice(site.from,site.to),new RegExp(site.name));
 assert.deepEqual(sites(d).map(s=>s.name),['run']);assert.ok(sites(d).every(s=>!Object.hasOwn(s,'owner')));
 const r=doc('a.rs','struct Scanner;\nimpl Scanner { pub fn walk(&self) {} fn stop(&self){} }');const methods=sites(r,{includeNested:true});assert.deepEqual(methods.map(s=>s.name),['walk','stop']);assert.ok(methods.every(s=>typeof s.owner==='string'&&s.owner.includes('Scanner')));for(const site of methods)assert.match(r.text.slice(site.from,site.to),new RegExp(site.name));
 for(const includeNested of[null,1,'true'])assert.throws(()=>sites(d,{includeNested}),/nested/i);
});

test('nested owner representation stays bounded without changing default inventory',()=>{
 const name='Long'+ 'a'.repeat(253),d=doc('a.ts',`class ${name} { method(){} }`);
 assert.deepEqual(sites(d,{includeNested:true}),[]);assert.deepEqual(sites(d),[]);
 const bounded=doc('a.ts',`class ${'A'.repeat(256)} { method(){} }`);assert.equal(sites(bounded,{includeNested:true})[0].owner.length,256);
});
