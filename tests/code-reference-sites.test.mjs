import test from 'node:test';
import assert from 'node:assert/strict';
import * as context from '../lib/code-context.mjs';
const doc=(relative,text)=>({relative,text});
const references=(document,options)=>context.codeReferenceSites(document,options);

test('bare TypeScript constant references have exact UTF16 ranges and callable owners',()=>{
 const d=doc('reader.ts','const MAX_BYTES = 123;\nexport function read(value: number) { return value > MAX_BYTES; }');
 assert.equal(typeof context.codeReferenceSites,'function');
 const sites=references(d);assert.deepEqual(sites.map(x=>x.name),['value','MAX_BYTES']);
 for(const site of sites){assert.equal(d.text.slice(site.from,site.to),site.name);assert.equal(site.owner,'read');assert.equal(site.analysis,'typescript-syntax');assert.deepEqual(Object.keys(site),['name','from','to','owner','analysis']);}
});
test('calls declarations strings comments properties imports exports and types are not reference sites',()=>{
 const d=doc('reader.ts','import { LIMIT as imported } from "x";\nexport { imported as LIMIT };\ntype Alias = LIMIT;\ninterface Shape { LIMIT: LIMIT }\nconst LIMIT = 123;\nfunction read(value: LIMIT) { /* LIMIT */ const text = "LIMIT"; helper(); obj.LIMIT; return LIMIT; }');
 const sites=references(d);assert.deepEqual(sites.map(x=>x.name),['obj','LIMIT']);
 assert.equal(sites.at(-1).from,d.text.lastIndexOf('LIMIT'));
});
test('computed property values and call arguments remain bare expression references',()=>{
 const d=doc('reader.ts','function read() { helper(LIMIT); return obj[LIMIT] + typeof LIMIT; }');
 assert.deepEqual(references(d).map(x=>x.name),['LIMIT','obj','LIMIT','LIMIT']);
});
test('Rust bare constants exclude calls fields scoped identifiers types strings and macros',()=>{
 const d=doc('reader.rs','const MAX_BYTES: usize = 123;\nfn read(value: usize) -> bool {\n // MAX_BYTES\n let _s = "MAX_BYTES";\n helper(); ignored!(MAX_BYTES);\n let _a = obj.MAX_BYTES; let _b = module::MAX_BYTES;\n value > MAX_BYTES\n}');
 const sites=references(d);assert.deepEqual(sites.map(x=>x.name),['obj','value','MAX_BYTES']);
 for(const site of sites){assert.equal(d.text.slice(site.from,site.to),site.name);assert.equal(site.owner,'read');assert.equal(site.analysis,'lezer-rust-syntax');}
});
test('reference ranges exclude occurrences outside the requested interval',()=>{
 const d=doc('reader.ts','const before = LIMIT;\nfunction read() { return LIMIT; }\nconst after = LIMIT;');
 const from=d.text.indexOf('function'),to=d.text.indexOf('\nconst after');
 const sites=references(d,{from,to});assert.equal(sites.length,1);assert.equal(sites[0].owner,'read');assert.equal(sites[0].from,d.text.indexOf('LIMIT;',from));
 assert.deepEqual(references(d,{from,to:from}),[]);
});
test('UTF16 offsets preserve Unicode and CRLF without evaluating source',()=>{
 const d=doc('reader.ts','// 😀한글\r\nfunction read() { return LIMIT + OTHER; }');
 const sites=references(d);assert.deepEqual(sites.map(x=>x.name),['LIMIT','OTHER']);assert.equal(sites[0].from,d.text.indexOf('LIMIT'));assert.equal(sites[0].to,sites[0].from+5);
});
test('limits are strict and results are deterministic source-ordered occurrences',()=>{
 const d=doc('reader.ts','function read() { return '+Array(140).fill('LIMIT').join('+')+'; }');
 assert.equal(references(d).length,32);assert.equal(references(d,{maxReferences:128}).length,128);assert.equal(references(d,{maxReferences:1}).length,1);
 const sites=references(d,{maxReferences:128});assert.deepEqual(sites,[...sites].sort((a,b)=>a.from-b.from));
 for(const maxReferences of[0,129,1.5,null,true,NaN,'2'])assert.throws(()=>references(d,{maxReferences}),/references.*1.*128/i);
 for(const range of[{from:-1},{from:1.5},{to:-1},{from:10,to:2},{to:d.text.length+1},{from:NaN},{to:null}])assert.throws(()=>references(d,range),/range|bounds/i);
});
test('unsupported or malformed documents provide no reference coverage claim',()=>{
 for(const d of[undefined,{},doc('reader.py','return LIMIT'),doc('reader.ts','function read( { return LIMIT;'),doc('reader.rs','fn read() { let x = ; LIMIT }')])assert.deepEqual(references(d),[]);
});
test('overlong and non-ASCII names are omitted without splitting them',()=>{
 const long='LIMIT'+'X'.repeat(130),d=doc('reader.ts',`function read() { return ${long} + 한도 + LIMIT; }`);
 assert.deepEqual(references(d).map(x=>x.name),['LIMIT']);
});

test('wrapped call and constructor targets are excluded while wrapped arguments remain values',()=>{
 const typescript=doc('reader.ts','function read() { (helper)(); helper!(); new Construct(); tag`value`; consume((LIMIT)); }');
 assert.deepEqual(references(typescript).map(x=>x.name),['LIMIT']);
 const rust=doc('reader.rs','fn read() { (helper)(); consume((LIMIT)); }');
 assert.deepEqual(references(rust).map(x=>x.name),['LIMIT']);
});
test('cached structures follow text changes and retain top-level and nested ownership',()=>{
 const d=doc('reader.ts','const limit = LIMIT; function outer() { function inner() { return OTHER; } }');
 const sites=references(d);assert.deepEqual(sites.map(x=>[x.name,x.owner]),[['LIMIT',null],['OTHER','outer.inner']]);
 d.text='function read() { return NEW_LIMIT; }';assert.deepEqual(references(d).map(x=>[x.name,x.owner]),[['NEW_LIMIT','read']]);
});
