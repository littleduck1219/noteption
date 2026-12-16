import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {buildSourceNavigationIndex as build,validateSourceNavigationIndex as validate,lookupSourceNavigation as lookup} from '../lib/source-navigation-index.mjs';
const identity={sourceRoot:'/project',projectId:'test',wikiRoot:'/wiki',storageRoot:'/storage'};
const doc=(relative,text)=>({kind:'code',root:'/project',path:'/project/'+relative,relative,text,hash:createHash('sha256').update(text).digest('hex')});
const make=(documents,extra={})=>build({documents,warnings:[],truncated:false,...extra},identity);
test('body-free deterministic snapshot preserves duplicate owners',()=>{const x=make([doc('a.ts','class A { same() {} } class B { same() {} }')]);assert.deepEqual(x.files[0].symbols.map(x=>x.owner),['A','B']);assert.ok(!JSON.stringify(x).includes('class A'));assert.deepEqual(validate(JSON.parse(JSON.stringify(x)),identity),x);const r=lookup(x,{query:'same'});assert.equal(r.files.length,1);for(const [k,v] of Object.entries({evidence:false,answerVerified:false,coverage:'unverified',snapshot:true}))assert.equal(r[k],v);});
test('unsupported and failed syntax retain partial paths',()=>{const x=make([doc('readme.md','private body'),doc('bad.ts','function {')]);assert.equal(x.files[0].reason,'no-callable-sites-or-unsupported');assert.equal(x.files[1].reason,'unsupported-parser');assert.ok(x.files.every(f=>f.symbols.length===0&&f.partial));});
test('Unicode path lookup and partial declarations',()=>{const x=make([doc('한글/작업.ts','function 작업() {}')]);assert.equal(lookup(x,{query:'작업'}).files.length,1);assert.equal(x.files[0].partial,true);});
test('declaration cap and scoped omissions',()=>{const x=make([doc('many.ts',Array.from({length:80},(_,i)=>`function fn${i}(){}`).join('\n'))]);assert.equal(x.files[0].symbols.length,64);assert.equal(x.files[0].truncated,true);assert.equal(lookup(x,{query:'many'}).truncated,true);assert.equal(make([],{warnings:['unreadable']}).truncated,true);});
test('reject forged docs, privacy, duplicates, root and size violations',()=>{for(const docs of [[{...doc('a.ts',''),hash:'a'.repeat(64)}],[doc('../a.ts','')],[doc('.env.ts','')],[doc('secret.ts','')],[doc('a.ts',''),doc('a.ts','')],[{...doc('a.ts',''),root:'/other'}],[doc('a.ts','a'.repeat(1048577))],Array.from({length:5001},(_,i)=>doc(i+'.ts',''))])assert.throws(()=>make(docs));});
test('strict loaded index schema and numeric/prototype safety',()=>{const base=make([doc('a.ts','function hi() {}')]);for(const mutate of [x=>x.version++,x=>x.parserVersion='other',x=>x.files[0].hash='x',x=>x.files[0].file='../bad.ts',x=>x.files[0].symbols[0].start=Infinity,x=>x.files[0].symbols[0].end=0,x=>x.files[0].body='secret',x=>x.files.push(x.files[0]),x=>x.identity.sourceRoot='/other',x=>Object.defineProperty(x,'__proto__',{value:{},enumerable:true})]){const x=structuredClone(base);mutate(x);assert.throws(()=>validate(x,identity));}assert.throws(()=>validate(Object.create(base),identity));assert.throws(()=>validate('x'.repeat(16777217),identity));});
test('lookup bounded deterministic output and invalid options',()=>{const x=make(Array.from({length:30},(_,i)=>doc(`file${i}.ts`,Array.from({length:10},(_,j)=>`function match${j}(){}`).join('\n'))));for(const maxBytes of [384,500,12000]){const r=lookup(x,{query:'match',maxBytes});assert.ok(Buffer.byteLength(JSON.stringify(r))<=maxBytes);assert.ok(r.files.length<=16);assert.ok(r.files.reduce((n,f)=>n+f.symbols.length,0)<=64);assert.equal(r.truncated,true);assert.deepEqual(r,lookup(x,{query:'match',maxBytes}));}for(const maxBytes of [0,383,12001,NaN])assert.throws(()=>lookup(x,{query:'match',maxBytes}));assert.throws(()=>lookup(x,{query:'x'.repeat(4097)}));});
test('reject hidden keys, array getters, accessor payloads and cap overflow',()=>{const base=make([doc('a.ts','function hi() {}')]);for(const mutate of [x=>Object.defineProperty(x,'body',{value:'hidden'}),x=>Object.defineProperty(x.files,'0',{get(){throw new Error('should not execute');}}),x=>Object.defineProperty(x.files[0],'hash',{get(){throw new Error('should not execute');}}),x=>x.files[0].symbols=Array(65).fill(x.files[0].symbols[0]),x=>x.files[0].symbols[0].owner='x'.repeat(257)]){const x=structuredClone(base);mutate(x);assert.throws(()=>validate(x,identity));}assert.throws(()=>make([doc('large.ts','x'.repeat(1048576)),...Array.from({length:16},(_,i)=>doc(`extra${i}.ts`,'x'.repeat(1048576)))]));});
test('lookup reserves matching declarations across files before optional symbols',()=>{const text=Array.from({length:60},(_,i)=>`function other${i}(){}`).join('\n')+'\nfunction wanted(){}';const r=lookup(make([doc('a.ts',text),doc('b.ts',text)]),{query:'wanted'});assert.equal(r.ranked,true);assert.equal(r.ranking,'lexical-navigation');assert.ok(r.files.every(f=>f.symbols.some(s=>s.name==='wanted')));});
test('lookup splits snake identifiers and acronyms with normalized query text',()=>{
 const x=make([doc('a.ts','function load_registry() {}\nfunction HTTPServer() {}')]);
 for(const query of ['load','registry','ｌｏａｄ','server'])assert.equal(lookup(x,{query}).files.length,1,query);
});
test('lookup rejects identity accessors without executing them',()=>{
 const x=make([doc('a.ts','function item() {}')]);let hits=0;
 Object.defineProperty(x,'identity',{enumerable:true,get(){hits++;return identity;}});
 assert.throws(()=>lookup(x,{query:'item'}));assert.equal(hits,0);
});
test('matching declarations precede unrelated declarations across files',()=>{
 const x=make([doc('a.ts',Array.from({length:32},(_,i)=>`function wanted${i}(){}`).join('\n')),...Array.from({length:15},(_,i)=>doc(`wanted${i}.ts`,Array.from({length:64},(_,j)=>`function other${j}(){}`).join('\n')))]);
 const r=lookup(x,{query:'wanted'}),symbols=r.files.flatMap(f=>f.symbols);
 assert.equal(symbols.filter(s=>s.name.startsWith('wanted')).length,32);
 assert.ok(symbols.length<=64);assert.equal(r.truncated,true);
});
test('extensionless source names follow existing case-insensitive source eligibility',()=>{
 for(const file of ['Makefile','makefile','Dockerfile','dockerfile']){
  const x=make([doc(file,'all:\n\techo done\n')]);assert.equal(x.files[0].file,file);assert.equal(x.files[0].reason,'unsupported-parser');
 }
});
test('natural multiline queries preserve facets while rejecting non-whitespace controls',()=>{
 const x=make([doc('a.ts','function load_registry() {}')]);
 for(const query of ['load\nregistry','load\r\nregistry','load\tregistry'])assert.equal(lookup(x,{query}).files.length,1);
 for(const query of ['load\0registry','load\x1bregistry','load\x0bregistry','load\x7fregistry'])assert.throws(()=>lookup(x,{query}));
});
test('focused identifier lookup omits unrelated declarations and signals omission',()=>{
 const x=make([doc('module.ts','function desiredEntry() {}\nfunction unrelated() {}')]);
 for(const maxBytes of [4000,12000]){
  const r=lookup(x,{query:'desiredEntry',maxBytes});
  assert.deepEqual(r.files[0].symbols.map(s=>s.name),['desiredEntry']);
  assert.equal(r.truncated,true);
  assert.equal(r.evidence,false);assert.equal(r.answerVerified,false);assert.equal(r.coverage,'unverified');
 }
});
test('matching-only packing preserves other file headers and matching owners across files',()=>{
 const x=make([doc('a.ts','class Wanted { run() {} }\nfunction other() {}'),doc('b.ts','class Wanted { work() {} }\nfunction other() {}'),doc('Wanted.ts','function irrelevant() {}')]);
 const r=lookup(x,{query:'Wanted'});
 assert.deepEqual(r.files.map(f=>[f.file,f.symbols.map(s=>s.name)]),[['Wanted.ts',[]],['a.ts',['run']],['b.ts',['work']]]);
 assert.equal(r.truncated,true);
});
test('matching-only selection uses existing snake camel and normalized lexical matches',()=>{
 const x=make([doc('a.ts','function load_registry() {}\nfunction HTTPServer() {}\nfunction camelValue() {}\nfunction unrelated() {}')]);
 for(const [query,want] of [['registry','load_registry'],['server','HTTPServer'],['value','camelValue'],['ｌｏａｄ','load_registry']]){
  assert.deepEqual(lookup(x,{query}).files[0].symbols.map(s=>s.name),[want]);
 }
});
test('path-only blank missing unsupported and declaration-free lookups retain discovery',()=>{
 const x=make([doc('module.ts','function first() {}\nfunction second() {}'),doc('manual.md','reference'),doc('empty.ts','const value = 1;')]);
 assert.deepEqual(lookup(x,{query:'module'}).files[0].symbols.map(s=>s.name),['first','second']);
 assert.equal(lookup(x,{query:'module'}).truncated,false);
 for(const query of ['', '   '])assert.deepEqual(lookup(x,{query}).files.map(f=>f.file),['empty.ts','manual.md','module.ts']);
 assert.deepEqual(lookup(x,{query:'notPresent'}).files,[]);
 for(const query of ['manual','empty']){const r=lookup(x,{query});assert.equal(r.files.length,1);assert.deepEqual(r.files[0].symbols,[]);assert.equal(r.truncated,false);}
});
test('matching-only small budgets retain deterministic caps and omission signals',()=>{
 const x=make(Array.from({length:20},(_,i)=>doc(`file${i}.ts`,'function wanted() {}\nfunction unrelated() {}')));
 for(const maxBytes of [384,500,1000,4000,12000]){
  const r=lookup(x,{query:'wanted',maxBytes});
  assert.ok(Buffer.byteLength(JSON.stringify(r))<=maxBytes);assert.ok(r.files.length<=16);
  assert.ok(r.files.flatMap(f=>f.symbols).every(s=>s.name==='wanted'));
  assert.ok(r.files.flatMap(f=>f.symbols).length<=64);assert.equal(r.truncated,true);
  assert.deepEqual(r,lookup(x,{query:'wanted',maxBytes}));
 }
});
