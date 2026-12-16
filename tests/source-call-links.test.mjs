import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import * as module from '../lib/source-call-links.mjs';
const doc=(relative,text)=>({kind:'code',root:'/project',path:'/project/'+relative,relative,text,hash:createHash('sha256').update(text).digest('hex')});
const chunk=(doc,from=0,to=doc.text.length)=>({doc,from,to,text:doc.text.slice(from,to)});
const links=(documents,focus,extra={})=>module.sourceCallLinks({documents,...extra},focus);
test('direct TypeScript calls locate shared cross-file helpers without body claims',()=>{
 const caller=doc('src/main.ts','export function load() { return read_json(); }'),target=doc('src/io.ts','export function read_json() { return {}; }');const out=links([caller,target],[chunk(caller)]);
 assert.equal(out.rootId,'source');assert.equal(out.ranked,false);assert.equal(out.evidence,false);assert.equal(out.binding,'unresolved-syntax-candidates');assert.deepEqual(out.links,[{symbol:'read_json',from:{file:'src/main.ts',start:1,end:1},to:{file:'src/io.ts',start:1,end:1,hash:target.hash}}]);assert.equal(JSON.stringify(out).includes('return {}'),false);
});
test('Rust calls and same-file declarations provide unread locations',()=>{
 const d=doc('src/main.rs','fn load() { read_json(); }\nfn read_json() {}');const out=links([d],[chunk(d)]);assert.equal(out.links[0].symbol,'read_json');assert.equal(out.links[0].to.start,2);
});
test('cross-file locations precede same-file and recursion is skipped',()=>{
 const a=doc('a.ts','function local() {} function run() { local(); remote(); run(); }'),b=doc('b.ts','function remote() {}');const out=links([a,b],[chunk(a)]);assert.deepEqual(out.links.map(l=>l.symbol),['remote','local']);
});
test('ambiguous declarations wrong case property scoped and macro calls are omitted',()=>{
 const caller=doc('a.ts','function run() { pay(); Pay(); obj.hidden(); }'),one=doc('b.ts','function pay() {} function hidden() {}'),two=doc('c.ts','function pay() {}');assert.equal(links([caller,one,two],[chunk(caller)]),null);
 const rust=doc('a.rs','fn run() { util::hidden(); hidden!(); }\nfn hidden() {}');assert.equal(links([rust],[chunk(rust)]),null);
});
test('large callees remain locations and calls deduplicate target sites',()=>{
 const a=doc('a.ts','function run() { helper(); helper(); }'),b=doc('b.ts','function helper() {\n'+('// x\n'.repeat(1000))+'}');const out=links([a,b],[chunk(a),chunk(a)]);assert.equal(out.links.length,1);assert.equal(out.links[0].to.end,1002);
});
test('Unicode and CRLF rows retain physical locations',()=>{
 const a=doc('한글/main.ts','// 😀\r\nfunction run() {\r\n helper();\r\n}'),b=doc('한글/io.ts','// 설명\r\nfunction helper() {\r\n return "가";\r\n}');const out=links([a,b],[chunk(a)]);assert.equal(out.links[0].from.start,3);assert.equal(out.links[0].to.start,2);assert.equal(out.links[0].to.end,4);
});
test('malformed index paths roots hashes and excluded entries fail closed',()=>{
 const a=doc('a.ts','function run() { helper(); }'),b=doc('b.ts','function helper() {}');
 for(const bad of [{...b,path:'/other/b.ts'},{...b,root:'/other',path:'/other/b.ts'},{...b,hash:'fake'},{...b,symlink:true},{...b,relative:'../b.ts'},{...b,relative:'private-key/b.ts',path:'/project/private-key/b.ts'},{...b,relative:'.hidden/b.ts',path:'/project/.hidden/b.ts'},{...b,relative:'node_modules/b.ts',path:'/project/node_modules/b.ts'}])assert.equal(links([a,bad],[chunk(a)]),null);
 assert.equal(links(Array(5001).fill(a),[chunk(a)]),null);
});
test('focus must be indexed matching source text with valid ranges and hash',()=>{
 const a=doc('a.ts','function run() { helper(); }'),b=doc('b.ts','function helper() {}');
 for(const c of [{...chunk(a),text:'changed'},{...chunk(a),from:-1},{...chunk(a),to:a.text.length+1},chunk({...a,hash:'0'.repeat(64)}),chunk(doc('outside.ts',a.text))])assert.equal(links([a,b],[c]),null);
 assert.equal(links([a,b],Array(9).fill(chunk(a))),null);
});
test('output is capped at four links and full1024 bytes with partial index flag',()=>{
 const names=Array.from({length:12},(_,i)=>'helper'+i),a=doc('a.ts','function run() {'+names.map(n=>n+'();').join('')+'}');const targets=names.map(n=>doc(n+'.ts','function '+n+'() {}'));const out=links([a,...targets],[chunk(a)],{warnings:['partial']});assert.equal(out.links.length,4);assert.ok(Buffer.byteLength(JSON.stringify(out))<=1024);assert.equal(out.indexPartial,true);
 const wide=targets.map((d,i)=>doc('long'.repeat(60)+i+'.ts',d.text));const small=links([a,...wide],[chunk(a)]);assert.ok(!small||Buffer.byteLength(JSON.stringify(small))<=1024);
});
test('recursive call does not hide a later nonrecursive call to the same declaration',()=>{
 const a=doc('a.ts','function helper() { helper(); }\nfunction run() { helper(); }');const out=links([a],[chunk(a)]);assert.ok(out);assert.equal(out.links[0].from.start,2);assert.equal(out.links[0].to.start,1);
});
test('noncallable declarations and shadow ambiguity are not promoted',()=>{
 const a=doc('a.ts','function run() { value(); }'),b=doc('b.ts','const value = 1; function helper() {} function other() { const helper = 1; }');assert.equal(links([a,b],[chunk(a)]),null);
 const invalid={...b,hash:'0'.repeat(64)};assert.equal(links([a,invalid],[chunk(a)]),null);
});
test('same-file top-level Rust helpers survive unrelated language and module collisions',()=>{
 const a=doc('desktop/a.rs','fn list_documents() { relations(); context(); }\nfn relations() {}\nfn context() {}'),b=doc('other/b.rs','fn context() {}'),js=doc('web/a.ts','const relations = 1; function context() {}');
 const out=links([a,b,js],[chunk(a)]);assert.deepEqual(out.links.map(l=>l.symbol),['relations','context']);assert.ok(out.links.every(l=>l.to.file===a.relative));
});
test('two Rust modules navigate their own local helper candidates separately',()=>{
 const a=doc('a.rs','fn entry_a() { context(); }\nfn context() {}'),b=doc('b.rs','fn entry_b() { context(); }\nfn context() {}');
 const out=links([a,b],[chunk(a),chunk(b)]);assert.equal(out.links.length,2);assert.deepEqual(out.links.map(l=>l.to.file),['a.rs','b.rs']);
});
test('cross-file candidates require compatible language and top-level unique callable sites',()=>{
 const a=doc('a.rs','fn list_documents() { relations(); }'),b=doc('b.rs','fn relations() {}'),js=doc('web.ts','function relations() {}');assert.equal(links([a,b,js],[chunk(a)]).links[0].to.file,'b.rs');
 assert.equal(links([a,b,doc('c.rs','fn relations() {}')],[chunk(a)]),null);
 const methods=doc('methods.ts','class Thing { relations() {} }');const caller=doc('caller.ts','function run() { relations(); }');assert.equal(links([caller,methods],[chunk(caller)]),null);
});
test('local scalar conflict remains ambiguous and two inspections locate relations then read_text',()=>{
 const ambiguous=doc('bad.ts','function run() { helper(); } function helper() {} const helper = 1;');assert.equal(links([ambiguous],[chunk(ambiguous)]),null);
 const a=doc('api.rs','fn list_documents() { relations(); }\nfn relations() { read_text(); }'),b=doc('io.rs','fn read_text() {}');
 const end=a.text.indexOf('\n'),first=links([a,b],[chunk(a,0,end)]);assert.equal(first.links[0].symbol,'relations');
 const second=links([a,b],[chunk(a,end+1)]);assert.equal(second.links[0].symbol,'read_text');for(const out of [first,second])assert.ok(Buffer.byteLength(JSON.stringify(out))<=1024);
});
test('top-level ambiguity is counted before declaration cap despite later nested same-name site',()=>{
 const caller=doc('caller.ts','function run() { helper(); }');
 const target=doc('helpers.ts','function helper() {}\nfunction helper() {}\nfunction wrapper() { function helper() {} }');
 assert.equal(links([caller,target],[chunk(caller)]),null);
});

test('opt-in discovery diagnostics preserve the exact default public shape',()=>{
 const a=doc('a.ts','function run(){ helper(); }'),b=doc('b.ts','function helper(){}'),index={documents:[a,b]},focus=[chunk(a)];
 const ordinary=module.sourceCallLinks(index,focus),diagnostic=module.sourceCallLinks(index,focus,{diagnostics:true});
 assert.equal(Object.hasOwn(ordinary,'discoveryTruncated'),false);assert.deepEqual(module.sourceCallLinks(index,focus,{diagnostics:false}),ordinary);
 assert.equal(diagnostic.discoveryTruncated,false);const {discoveryTruncated,...base}=diagnostic;assert.deepEqual(base,ordinary);
 for(const diagnostics of[null,1,'true',{}])assert.throws(()=>module.sourceCallLinks(index,focus,{diagnostics}),/diagnostics.*boolean/i);
});
test('discovery diagnostics disclose omitted unique targets beyond four without flagging exactly four',()=>{
 for(const count of[4,5]){
  const names=Array.from({length:count},(_,i)=>'helper'+i),a=doc('a.ts','function run(){ '+names.map(n=>n+'();').join('')+' }'),targets=names.map(n=>doc(n+'.ts','function '+n+'(){}'));
  const out=module.sourceCallLinks({documents:[a,...targets]},[chunk(a)],{diagnostics:true});assert.equal(out.links.length,4);assert.equal(out.discoveryTruncated,count>4);assert.ok(Buffer.byteLength(JSON.stringify(out))<=1024);
 }
});
test('known name and occurrence discovery caps survive as empty diagnostic results',()=>{
 const many=doc('a.ts','function run(){ '+Array.from({length:13},(_,i)=>'unknown'+i+'();').join('')+' }');
 assert.equal(module.sourceCallLinks({documents:[many]},[chunk(many)]),null);
 const names=module.sourceCallLinks({documents:[many]},[chunk(many)],{diagnostics:true});assert.deepEqual(names.links,[]);assert.equal(names.discoveryTruncated,true);
 const repeated=doc('b.ts','function run(){ '+Array(32).fill('unknown();').join('')+' helper(); }\nfunction helper(){}');
 const occurrence=module.sourceCallLinks({documents:[repeated]},[chunk(repeated,0,repeated.text.indexOf('\n'))],{diagnostics:true});assert.deepEqual(occurrence.links,[]);assert.equal(occurrence.discoveryTruncated,true);
 const exactly=doc('c.ts','function run(){ '+Array(32).fill('unknown();').join('')+' }');assert.equal(module.sourceCallLinks({documents:[exactly]},[chunk(exactly)],{diagnostics:true}),null);
});
test('diagnostic byte omissions return a bounded empty locator list instead of disappearing',()=>{
 const a=doc('a.ts','function run(){ helper(); }'),b=doc(Array(4).fill('x'.repeat(210)).join('/')+'/helper.ts','function helper(){}');
 assert.equal(module.sourceCallLinks({documents:[a,b]},[chunk(a)]),null);
 const out=module.sourceCallLinks({documents:[a,b]},[chunk(a)],{diagnostics:true});assert.ok(out);assert.deepEqual(out.links,[]);assert.equal(out.discoveryTruncated,true);assert.ok(Buffer.byteLength(JSON.stringify(out))<=1024);
});
test('later focus calls and duplicate targets keep diagnostic completeness conservative without mutation',()=>{
 const a=doc('a.ts','function first(){ '+Array.from({length:12},(_,i)=>'unknown'+i+'();').join('')+' }'),b=doc('b.ts','function second(){ helper(); }\nfunction helper(){}');
 const input={documents:[a,b]},focus=[chunk(a),chunk(b,0,b.text.indexOf('\n'))],before=JSON.stringify(input);
 const out=module.sourceCallLinks(input,focus,{diagnostics:true});assert.deepEqual(out.links,[]);assert.equal(out.discoveryTruncated,true);assert.equal(JSON.stringify(input),before);
 const d=doc('d.ts','function run(){ h0();h1();h2();h3();h3(); }\nfunction h0(){}function h1(){}function h2(){}function h3(){}');
 const duplicates=module.sourceCallLinks({documents:[d]},[chunk(d,0,d.text.indexOf('\n'))],{diagnostics:true});assert.equal(duplicates.links.length,4);assert.equal(duplicates.discoveryTruncated,false);
});
