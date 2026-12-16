import test from 'node:test';
import assert from 'node:assert/strict';
import * as source from '../lib/source-retrieval.mjs';
const doc=relative=>({kind:'code',root:'/project',path:'/project/'+relative,relative,text:'unread text must never appear'});
const map=(documents,options={},extra={})=>source.sourceProjectMap({documents,...extra},options);
test('exports a pure indexed unread map including four-deep Rust paths',()=>{
 assert.equal(typeof source.sourceProjectMap,'function');
 const out=map([doc('a/b/c/d/worker.rs'),doc('main.ts')]);
 assert.deepEqual(out,{rootId:'source',ranked:false,evidence:false,directories:[{path:'.',files:['main.ts']},{path:'a/b/c/d',files:['worker.rs']}],listedFiles:2,indexedFiles:2,truncated:false});
 assert.equal(JSON.stringify(out).includes('unread text'),false);
});
test('deterministically groups sorted files and favors implementation over reference under cap',()=>{
 const docs=Array.from({length:65},(_,i)=>doc('docs/'+String(i).padStart(2,'0')+'.md')).concat(doc('z/main.rs'));
 const a=map(docs),b=map([...docs].reverse());assert.deepEqual(a,b);assert.ok(a.directories.some(d=>d.path==='z'));assert.ok(a.listedFiles<=64);assert.equal(a.indexedFiles,66);assert.equal(a.truncated,true);
 for(const d of a.directories)assert.deepEqual(d.files,[...d.files].sort());
});
test('encoded byte budget includes Unicode and all metadata',()=>{
 const docs=Array.from({length:80},(_,i)=>doc('소스/하위/'+i+'가'.repeat(30)+'.ts'));
 for(const maxBytes of [384,512,1536]){const out=map(docs,{maxBytes});assert.ok(out);assert.ok(Buffer.byteLength(JSON.stringify(out))<=maxBytes);assert.ok(out.listedFiles<=64);assert.equal(out.truncated,true);}
 for(const maxBytes of [383,1537,NaN,512.5])assert.throws(()=>map([doc('a.ts')],{maxBytes}));
});
test('rejects malformed mixed-root private excluded symlink and duplicate paths',()=>{
 for(const relative of ['/a.ts','../a.ts','a/../b.ts','a/./b.ts','a//b.ts','a\\b.ts','a\0.ts','a\nb.ts','.hidden/a.ts','src/secret.ts','node_modules/a.ts','target/a.rs'])assert.equal(map([doc(relative)]),null,relative);
 const a=doc('a.ts');for(const bad of [{...a,path:'/else/a.ts'},{...a,root:'relative'},{...a,kind:'wiki'},{...a,symlink:true}])assert.equal(map([bad]),null);
 assert.equal(map([a,{...doc('b.ts'),root:'/other',path:'/other/b.ts'}]),null);assert.equal(map([a,{...a}]),null);
});
test('empty index is null and warnings or prior truncation remain partial',()=>{
 assert.equal(map([]),null);assert.equal(source.sourceProjectMap(null),null);
 for(const extra of [{warnings:['unreadable']},{truncated:true}])assert.equal(map([doc('a.ts')],{},extra).truncated,true);
});
test('cardinality cap is exactly 64 when short names fit and never emits oversized single paths',()=>{
 const docs=Array.from({length:65},(_,i)=>doc(i+'.ts'));const out=map(docs);
 assert.equal(out.listedFiles,64);assert.equal(out.truncated,true);assert.ok(Buffer.byteLength(JSON.stringify(out))<=1536);
 assert.equal(map([doc('x'.repeat(1600)+'.ts')]),null);
 const unread=doc('safe.rs');Object.defineProperty(unread,'text',{get(){throw new Error('must not read content');}});Object.defineProperty(unread,'hash',{get(){throw new Error('must not read hash');}});
 assert.equal(map([unread]).listedFiles,1);
});
