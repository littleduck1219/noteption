import test from 'node:test';
import assert from 'node:assert/strict';
import { codeCallSites } from '../lib/code-context.mjs';
const doc=(text,relative='sample.ts')=>({text,relative});

test('returns direct calls in original source order with lexical owners and bounded duplicates',()=>{
 const d=doc('function outer() { helper(inner()); const nested=()=>{ helper(); }; helper(); }');
 const sites=codeCallSites(d);
 assert.deepEqual(sites.map(s=>s.name),['helper','inner','helper','helper']);
 assert.deepEqual(sites.map(s=>s.owner),['outer','outer','outer.nested','outer']);
 assert.deepEqual(sites.map(s=>d.text.slice(s.from,s.to)),['helper(inner())','inner()','helper()','helper()']);
 assert.ok(sites.every(s=>s.analysis==='typescript-syntax'));
 assert.deepEqual(Object.keys(sites[0]).sort(),['analysis','from','name','owner','to']);
 assert.deepEqual(codeCallSites(d,{maxCalls:2}),sites.slice(0,2));
});

test('accepts simple generic calls with exact case but excludes methods, qualified and indirect calls',()=>{
 const d=doc('Helper<T>(); helper(); obj.helper(); obj["helper"](); ns.helper<T>(); (helper)(); new Helper(); helper?.();');
 assert.deepEqual(codeCallSites(d).map(s=>d.text.slice(s.from,s.to)),['Helper<T>()','helper()','helper?.()']);
 assert.deepEqual(codeCallSites(d).map(s=>s.name),['Helper','helper','helper']);
});

test('preserves Unicode prefix, BOM, CRLF and full-call UTF16 intervals',()=>{
 const prefix='\ufeff// 🦆 한글\r\n';const text=prefix+'function caller() { helper("🦆"); }\r\n';const d=doc(text);
 const [site]=codeCallSites(d);assert.equal(site.from,text.indexOf('helper('));assert.equal(site.to,site.from+'helper("🦆")'.length);assert.equal(text.slice(site.from,site.to),'helper("🦆")');
 assert.deepEqual(codeCallSites(d,{from:site.from,to:site.to}),[site]);
 assert.deepEqual(codeCallSites(d,{from:site.from+1,to:site.to}),[]);
 assert.deepEqual(codeCallSites(d,{from:site.from,to:site.to-1}),[]);
});

test('comments, strings, templates and non-ASCII or escaped identifier names do not create calls',()=>{
 const d=doc('// helper()\n/* helper() */\nconst value="helper()"; const fence="```ts\\nhelper()\\n```"; const t=`helper()`; 함수(); hélper(); hel\\u0070er(); actual();');
 assert.deepEqual(codeCallSites(d).map(s=>s.name),['actual']);
 assert.deepEqual(codeCallSites(doc('```ts\nhelper()\n```','guide.md')),[]);
});

test('Rust direct generic calls exclude qualified, field and macro calls',()=>{
 const d=doc('fn outer() { helper::<T>(); module::helper(); module::helper::<T>(); object.helper(); println!("helper()"); custom!{ helper(); } Helper(); helper(); }','sample.rs');
 const sites=codeCallSites(d);assert.deepEqual(sites.map(s=>s.name),['helper','Helper','helper']);
 assert.deepEqual(sites.map(s=>d.text.slice(s.from,s.to)),['helper::<T>()','Helper()','helper()']);
 assert.ok(sites.every(s=>s.owner==='outer'&&s.analysis==='lezer-rust-syntax'));
});

test('Rust original offsets and nested calls remain actual syntax locations',()=>{
 const d=doc('\ufeff// 🦆\r\nfn caller() { helper(inner()); }\r\n','sample.rs');
 const sites=codeCallSites(d);assert.deepEqual(sites.map(s=>s.name),['helper','inner']);
 assert.equal(sites[0].from,d.text.indexOf('helper('));assert.equal(d.text.slice(sites[1].from,sites[1].to),'inner()');
 assert.deepEqual(codeCallSites(d,{from:sites[1].from,to:sites[1].to}),[sites[1]]);
});

test('rejects invalid bounds and call caps while empty intervals are valid',()=>{
 const d=doc('helper();');
 for(const options of [{from:-1},{from:1.5},{from:'0'},{to:99},{to:-1},{from:4,to:2},{maxCalls:0},{maxCalls:33},{maxCalls:1.5}])assert.throws(()=>codeCallSites(d,options),/range|bound|calls/i);
 assert.deepEqual(codeCallSites(d,{from:0,to:0}),[]);
 assert.equal(codeCallSites(doc(Array(40).fill('helper();').join('')),{maxCalls:32}).length,32);
});

test('unsupported, invalid or unavailable syntax returns no guessed calls and never reads the source path',()=>{
 assert.deepEqual(codeCallSites(doc('helper();','file.py')),[]);
 assert.deepEqual(codeCallSites(doc('function broken( { helper();')),[]);
 assert.deepEqual(codeCallSites(doc('fn broken( { helper();','file.rs')),[]);
 assert.deepEqual(codeCallSites(null),[]);assert.deepEqual(codeCallSites({relative:'file.ts'}),[]);
 assert.equal(codeCallSites(doc('helper();','/nonexistent/must-not-read.ts')).length,1);
 const d=doc('first();');assert.equal(codeCallSites(d)[0].name,'first');d.text='second();';assert.equal(codeCallSites(d)[0].name,'second');
});
