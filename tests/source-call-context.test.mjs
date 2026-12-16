import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import * as module from '../lib/source-call-context.mjs';
const doc=(relative,text)=>({kind:'code',root:'/project',path:'/project/'+relative,relative,text,hash:createHash('sha256').update(text).digest('hex')});
const chunk=(doc,from=0,to=doc.text.length)=>({doc,from,to,text:doc.text.slice(from,to)});
const context=(documents,focus,extra={})=>module.sourceCallContext({documents,...extra},focus);
const headings=result=>result?.chunks.map(c=>c.heading)??[];
function originalChunks(result){
 for(const c of result.chunks){assert.equal(c.text,c.doc.text.slice(c.from,c.to));assert.equal(c.start,c.doc.text.slice(0,c.from).split('\n').length);assert.equal(c.end,c.doc.text.slice(0,c.to-1).split('\n').length);assert.ok(Buffer.byteLength(c.text)<=1536);}
 assert.ok(result.chunks.length<=6);assert.ok(result.chunks.reduce((n,c)=>n+Buffer.byteLength(c.text),0)<=4096);
}
test('two-hop TypeScript helper definitions and same-file scalar references retain exact originals',()=>{
 const a=doc('entry.ts','export function load(v) { return readRecords(v); }');
 const b=doc('reader.ts','const MAX_BYTES = 1048576;\nexport function readRecords(v) { return readBytes(v); }\nfunction readBytes(v) { if (v.length > MAX_BYTES) throw new Error("size"); return v; }');
 const before=JSON.stringify([a,b]),out=context([a,b],[chunk(a)]);assert.ok(out);assert.deepEqual(headings(out),['readRecords','readBytes','MAX_BYTES']);
 assert.equal(out.ranked,false);assert.equal(out.lexicalMatch,false);assert.equal(out.binding,'unresolved-syntax-candidates');assert.equal(out.indexPartial,false);assert.equal(out.truncated,false);originalChunks(out);assert.equal(JSON.stringify([a,b]),before);
 assert.ok(out.chunks.every(c=>c.doc===b));
});
test('Rust relation reader chain includes its shared guard and referenced scalar without evaluation',()=>{
 const d=doc('api.rs','const MAX_BYTES: usize = 1048576;\npub fn list_documents() { relations(); }\nfn relations() { read_text(); }\nfn read_text() { if size > MAX_BYTES { panic!(); } }');
 const from=d.text.indexOf('pub fn'),to=d.text.indexOf('\nfn relations');const out=context([d],[chunk(d,from,to)]);
 assert.deepEqual(headings(out),['relations','read_text','MAX_BYTES']);assert.match(out.chunks.find(c=>c.heading==='read_text').text,/MAX_BYTES/);originalChunks(out);
});
test('same-file scalar references work without a callee and ignore text-only names',()=>{
 const d=doc('a.ts','const LIMIT = 5;\nfunction run(v) { return v > LIMIT; }'),from=d.text.indexOf('function');
 assert.deepEqual(headings(context([d],[chunk(d,from)])),['LIMIT']);
 for(const body of ['return "LIMIT";','/* LIMIT */ return 1;','return obj.LIMIT;']){
  const x=doc('x.ts','const LIMIT=5; function run(){ '+body+' }');assert.equal(context([x],[chunk(x,x.text.indexOf('function'))]),null);
 }
});
test('ambiguous declarations and incompatible or scoped targets remain unsupported',()=>{
 const a=doc('a.ts','function run(){ helper(); }'),b=doc('b.ts','function helper() {}'),c=doc('c.ts','function helper() {}');assert.equal(context([a,b,c],[chunk(a)]),null);
 const r=doc('r.rs','fn run(){ util::helper(); helper!(); thing.helper(); }\nfn helper(){}');assert.equal(context([r],[chunk(r,0,r.text.indexOf('\n'))]),null);
 const v=doc('v.ts','const LIMIT=1;const LIMIT=2;function run(){ return LIMIT; }');assert.equal(context([v],[chunk(v,v.text.indexOf('function'))]),null);
});
test('indexed roots, hashes, paths, links, and original focus identity fail closed even for scalar-only focus',()=>{
 const d=doc('a.ts','const LIMIT=5;function run(){ return LIMIT; }'),f=chunk(d,d.text.indexOf('function'));
 for(const bad of [{...d,hash:'0'.repeat(64)},{...d,path:'/other/a.ts'},{...d,relative:'../a.ts'},{...d,symlink:true},{...d,relative:'secret/a.ts',path:'/project/secret/a.ts'}])assert.equal(context([bad],[{...f,doc:bad}]),null);
 assert.equal(context([d,doc('b.ts','const X=1;')].map((x,i)=>i?{...x,root:'/other',path:'/other/b.ts'}:x),[f]),null);
 for(const focus of [{...f,text:'changed'},{...f,from:-1},{...f,to:d.text.length+1},chunk(doc('outside.ts',d.text))])assert.equal(context([d],[focus]),null);
 assert.equal(context(Array(5001).fill(d),[f]),null);assert.equal(context([d],Array(9).fill(f)),null);
});
test('partial original overlaps are not expanded but their helpers can still be traversed',()=>{
 const a=doc('a.ts','function run(){ helper(); }\nfunction helper(){ remote(); }'),b=doc('b.ts','function remote() {}');
 const from=a.text.indexOf('function helper');const out=context([a,b],[chunk(a,0,from),chunk(a,from,from+20)]);
 assert.deepEqual(headings(out),['remote']);assert.equal(out.chunks[0].doc,b);
});
test('cycles and repeated calls never duplicate focus or target originals',()=>{
 const d=doc('a.ts','function run(){ helper(); helper(); }\nfunction helper(){ run(); }');const out=context([d],[chunk(d,0,d.text.indexOf('\n'))]);
 assert.deepEqual(headings(out),['helper']);originalChunks(out);
});
test('depth beyond two, oversized definitions and output limits disclose known omissions',()=>{
 const d=doc('a.ts','function root(){ one(); }\nfunction one(){ two(); }\nfunction two(){ three(); }\nfunction three(){}');const out=context([d],[chunk(d,0,d.text.indexOf('\n'))]);
 assert.deepEqual(headings(out),['one','two']);assert.equal(out.truncated,true);
 const large=doc('large.ts','function helper(){\n'+('// x\n'.repeat(500))+'}'),a=doc('entry.ts','function run(){ helper(); }');const skipped=context([a,large],[chunk(a)]);assert.ok(skipped);assert.equal(skipped.truncated,true);assert.deepEqual(skipped.chunks,[]);
 const names=Array.from({length:12},(_,i)=>'fn'+i),targets=names.map(n=>doc(n+'.ts','function '+n+'(){ '+('/* padding */'.repeat(30))+' }'));
 const entry=doc('entry.ts','function run(){ '+names.map(n=>n+'();').join('')+' }');const bounded=context([entry,...targets],[chunk(entry)]);originalChunks(bounded);
});
test('at most two same-file scalar snippets are returned and scalar initializers are not expanded',()=>{
 const d=doc('a.ts','const A=B; const B=C; const C=1;\nfunction run(){ return A+B+C; }');const out=context([d],[chunk(d,d.text.indexOf('function'))]);
 assert.equal(out.chunks.length,2);assert.equal(out.truncated,true);assert.deepEqual(headings(out),['A','B']);
 const one=doc('b.ts','const A=B; const B=1;\nfunction run(){ return A; }');assert.deepEqual(headings(context([one],[chunk(one,one.text.indexOf('function'))])),['A']);
});
test('Unicode and CRLF offsets and partial source index signals remain bounded',()=>{
 const a=doc('한글/main.ts','// 😀\r\nfunction run(){ helper(); }'),b=doc('한글/help.ts','// 설명\r\nconst LIMIT=2;\r\nfunction helper(){ return LIMIT; }');const out=context([a,b],[chunk(a)],{warnings:['partial']});
 assert.equal(out.indexPartial,true);assert.equal(out.chunks[0].start,3);assert.equal(out.chunks[1].start,2);originalChunks(out);
});

test('known same-file scalar shadows are omitted instead of promoting a global candidate',()=>{
 const d=doc('shadow.ts','const LIMIT=5;\nfunction run(){ const LIMIT=7; return LIMIT; }');
 assert.equal(context([d],[chunk(d,d.text.indexOf('function'))]),null);
});
test('known same-file callable shadows do not become global or cross-file bodies',()=>{
 const d=doc('shadow.ts','function helper() {}\nfunction run(){ function helper() {} helper(); }');assert.equal(context([d],[chunk(d,d.text.indexOf('function run'))]),null);
 const a=doc('a.ts','function run(){ const helper=()=>{}; helper(); }'),b=doc('b.ts','function helper(){}');assert.equal(context([a,b],[chunk(a)]),null);
});

test('six-output and fourKiB caps keep complete snippets and mark omissions',()=>{
 const names=['h0','h1','h2','h3'],entry=doc('entry.ts','function run(){ '+names.map(n=>n+'();').join('')+' }');
 const docs=names.flatMap((n,i)=>[doc(n+'.ts','function '+n+'(){ leaf'+i+'(); }'),doc('leaf'+i+'.ts','function leaf'+i+'() {}')]);
 const out=context([entry,...docs],[chunk(entry)]);assert.equal(out.chunks.length,6);assert.equal(out.truncated,true);originalChunks(out);
 const padded=names.map(n=>doc(n+'.ts','function '+n+'(){ '+('/* padding */'.repeat(90))+' }'));
 const bytes=context([entry,...padded],[chunk(entry)]);assert.equal(bytes.truncated,true);originalChunks(bytes);assert.ok(bytes.chunks.length<4);
});
test('oversized parents may expose a bounded child while retained truncation signals the missing parent',()=>{
 const a=doc('a.ts','function run(){ helper(); }'),b=doc('b.ts','function helper(){\n'+('// x\n'.repeat(500))+' leaf(); }\nfunction leaf() { return 1; }');const out=context([a,b],[chunk(a)]);
 assert.equal(out.truncated,true);assert.deepEqual(headings(out),['leaf']);originalChunks(out);
});
test('scalar lookup stays same-file and ignores unsupported languages',()=>{
 const a=doc('a.ts','function run(){ return LIMIT; }'),b=doc('b.ts','const LIMIT=5;');assert.equal(context([a,b],[chunk(a)]),null);
 const python=doc('a.py','LIMIT=5\ndef run(): return LIMIT');assert.equal(context([python],[chunk(python)]),null);
});
test('a known reference-discovery cap leaves an explicit incomplete empty result',()=>{
 const names=Array.from({length:32},(_,i)=>'value'+i),d=doc('a.ts','const LIMIT=5;\nfunction run(){ return '+[...names,'LIMIT'].join('+')+'; }');
 const out=context([d],[chunk(d,d.text.indexOf('function'))]);assert.ok(out);assert.equal(out.truncated,true);assert.deepEqual(out.chunks,[]);
});

test('upstream discovery limits propagate even when four small bodies fit the local context budget',()=>{
 const names=['a','b','c','d','e'].map(x=>'helper_'+x),entry=doc('entry.ts','function run(){ '+names.map(name=>name+'();').join('')+' }');
 const helpers=names.map(name=>doc(name+'.ts','function '+name+'(){}'));
 const out=context([entry,...helpers],[chunk(entry)]);assert.ok(out);assert.equal(out.chunks.length,4);assert.equal(out.truncated,true);originalChunks(out);
});
test('upstream locator byte omission retains an incomplete empty context instead of claiming no context',()=>{
 const entry=doc('entry.ts','function run(){ helper(); }'),helper=doc(('a'.repeat(60)+'/').repeat(18)+'helper.ts','function helper(){}');
 const out=context([entry,helper],[chunk(entry)]);assert.ok(out);assert.equal(out.truncated,true);assert.deepEqual(out.chunks,[]);
});

test('partial helper focus omission is disclosed while full or adjacent union coverage is complete',()=>{
 const a=doc('a.ts','function run(){ helper(); }\nfunction helper(){ return 1; }'),from=a.text.indexOf('function helper'),middle=from+20;
 const partial=context([a],[chunk(a,0,from),chunk(a,from,middle)]);
 assert.ok(partial);assert.deepEqual(partial.chunks,[]);assert.equal(partial.truncated,true);
 assert.equal(context([a],[chunk(a,0,from),chunk(a,from)]),null);
 assert.equal(context([a],[chunk(a,0,from),chunk(a,middle),chunk(a,from,middle)]),null);
 const gap=context([a],[chunk(a,0,from),chunk(a,from,middle),chunk(a,middle+1)]);
 assert.ok(gap);assert.equal(gap.truncated,true);assert.deepEqual(gap.chunks,[]);
});
