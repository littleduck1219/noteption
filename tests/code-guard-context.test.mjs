import test from 'node:test';
import assert from 'node:assert/strict';
import * as code from '../lib/code-context.mjs';
const doc=(text,relative='a.ts')=>({text,relative});
function chunk(d,needle){const from=d.text.indexOf(needle);assert.ok(from>=0);return {doc:d,from,to:from+needle.length,text:needle,heading:'focus'};}
function inspect(d,needle,options){assert.equal(typeof code.codeGuardContext,'function');return code.codeGuardContext(chunk(d,needle),options);}
test('long enclosing function retains nested syntactic prefixes before selected call',()=>{
 const d=doc('function route(flag,ready){\n'+ '// padding\n'.repeat(35)+'if(flag){\n if(ready){\n  work();\n }\n}\n}');
 const c=chunk(d,'work()'),r=inspect(d,'work()');assert.ok(r.required.some(x=>d.text.slice(x.from,x.to).startsWith('if(flag)')));assert.ok(r.required.some(x=>d.text.slice(x.from,x.to).startsWith('if(ready)')));assert.equal(r.proposal.text,d.text.slice(r.proposal.from,r.proposal.to));assert.ok(r.proposal.from<=c.from&&r.proposal.to>=c.to);assert.ok(!r.proposal.text.includes('function route'));
});
test('else prefix includes exact earlier branch and partial prefix overlap is not lost',()=>{
 const d=doc('function run(x){ if(x){ first(); } else { second(); } }'),c=chunk(d,'else { second()'),r=code.codeGuardContext(c);assert.equal(d.text.slice(r.required[0].from,r.required[0].to),'if(x){ first(); } else {');assert.equal(r.proposal.text,d.text.slice(r.proposal.from,r.proposal.to));assert.ok(r.proposal.text.includes(c.text));
});
test('conditional arms short circuit loops and switch clauses preserve raw prefixes',()=>{
 for(const [text,needle,prefix]of [
  ['const v = ok ? yes() : no();','yes()','ok ? '],['const v = ok ? yes() : no();','no()','ok ? yes() : '],
  ['ready && work();','work()','ready && '],['ready || work();','work()','ready || '],['ready ?? work();','work()','ready ?? '],
  ['for(let i=0;i<2;i++){ work(); }','work()','for(let i=0;i<2;i++){'],['while(ready){ work(); }','work()','while(ready){'],
  ['for(const x of xs) work(x);','work(x)','for(const x of xs) '],['for(const k in xs) work(k);','work(k)','for(const k in xs) '],
  ['do { work(); } while(ready);','work()','do {'],['switch(x){case 1: first(); break; default: work();}','work()','switch(x){case 1: first(); break; default: ']
 ]){const d=doc(text),r=inspect(d,needle);assert.ok(r.required.some(x=>d.text.slice(x.from,x.to)===prefix),text);}
});
test('function boundaries exclude guards outside callbacks and unrelated functions',()=>{
 const d=doc('if(flag){ function outer(){ return ()=>work(); } } function other(){if(hidden){ nope(); }}');const r=inspect(d,'work()');assert.deepEqual(r.required,[]);assert.equal(r.proposal.text,'work()');
});
test('fake guard strings/comments do not produce control prefixes; Unicode offsets stay UTF16',()=>{
 const fake=doc('const s="if(fake){ nope() }"; /* if(comment){} */ function run(){ work(); }');assert.deepEqual(inspect(fake,'work()').required,[]);
 const d=doc('const label="😀한"; if(flag){ work(); }'),r=inspect(d,'work()');assert.equal(r.required[0].from,d.text.indexOf('if(flag)'));assert.equal(r.proposal.text,d.text.slice(r.proposal.from,r.proposal.to));
});
test('oversized contiguous prefix keeps requirements without shrinking selected text',()=>{
 const d=doc('if(flag){ first("'+'x'.repeat(500)+'"); } else { work(); }'),r=inspect(d,'work()',{maxBytes:128});assert.ok(r.required.length);assert.equal(r.proposal,null);
});
test('unsupported malformed invalid chunks and cache mutation fail conservatively',()=>{
 assert.equal(inspect(doc('if(a){ work();','bad.ts'),'work()'),null);assert.equal(inspect(doc('if a { work(); }','a.rs'),'work()'),null);assert.equal(inspect(doc('if a: work()','a.py'),'work()'),null);
 const d=doc('if(a){ work(); }');assert.ok(inspect(d,'work()').required.length);d.text='function run(){ work(); }';assert.deepEqual(inspect(d,'work()').required,[]);
 for(const maxBytes of [127,4097,NaN,1.5])assert.throws(()=>inspect(d,'work()',{maxBytes}));assert.equal(code.codeGuardContext({...chunk(d,'work()'),text:'tampered'}),null);
});

test('aggregate syntax work cap includes ancestor probes after successful cached parsing',()=>{
 const padding=Array(45).fill('if(flag){').join(''),close='}'.repeat(45);
 const text='function many(flag){'+padding+Array(1600).fill('work();').join('')+close+'}';
 const d=doc(text);assert.ok(code.codeContextChunks(d,{symbol:'many',maxBytes:128}).length,'existing parser accepts this legal AST under its own node cap');
 const c={doc:d,from:0,to:text.length,text};assert.equal(code.codeGuardContext(c),null,'aggregate ancestor work must abort rather than claim complete analysis');
 const small=doc('function few(flag){'+padding+'work();'+close+'}');assert.ok(inspect(small,'work()'));
});
