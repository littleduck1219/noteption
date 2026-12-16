import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import * as module from '../lib/source-symbol-map.mjs';
const doc=(relative,text)=>({kind:'code',root:'/project',path:'/project/'+relative,relative,text,hash:createHash('sha256').update(text).digest('hex')});
const map=(documents,options={},extra={})=>module.sourceSymbolMap({documents,...extra},options);
test('exports a pure unread syntax map with physical source rows and public names first',()=>{
 assert.equal(typeof module.sourceSymbolMap,'function');
 const rust=doc('desktop/documents.rs','fn helper() {}\n\npub fn list_documents() { helper(); }\npub fn open_document() {}');
 const out=map([rust]);
 assert.deepEqual(out,{rootId:'source',ranked:false,evidence:false,binding:'syntax-declarations',indexedFiles:1,listedFiles:1,truncated:true,files:[{file:'desktop/documents.rs',symbols:[{name:'list_documents',start:3,end:3},{name:'open_document',start:4,end:4}]}]});
 assert.equal(JSON.stringify(out).includes('helper();'),false);
});
test('map uses stable file breadth before second declarations and caps file count',()=>{
 const docs=Array.from({length:18},(_,i)=>doc('src/'+String(i).padStart(2,'0')+'.ts',`export function first${i}() {}\nexport function second${i}() {}`));
 const a=map(docs),b=map([...docs].reverse());assert.deepEqual(a,b);assert.ok(a.listedFiles<=16);assert.equal(a.indexedFiles,18);assert.equal(a.truncated,true);
 assert.deepEqual(a.files.map(x=>x.file),[...a.files.map(x=>x.file)].sort());
 assert.ok(a.files.every(x=>x.symbols.length>=1&&x.symbols.length<=2));
});
test('full encoded byte limits include Unicode names and only complete locations are admitted',()=>{
 const docs=Array.from({length:22},(_,i)=>doc('소스/'+i+'가'.repeat(12)+'.ts',`export function entry${i}() {\n return "본문";\n}`));
 for(const maxBytes of[384,512,1536]){const out=map(docs,{maxBytes});assert.ok(out);assert.ok(Buffer.byteLength(JSON.stringify(out))<=maxBytes);assert.equal(out.truncated,true);assert.ok(out.files.every(x=>x.symbols.every(s=>s.start===1&&s.end===3)));}
 assert.equal(map([doc('x'.repeat(1600)+'.ts','export function entry() {}')]),null);
 for(const maxBytes of[383,1537,512.5,NaN,'512'])assert.throws(()=>map([doc('a.ts','function entry() {}')],{maxBytes}),/budget/i);
});
test('malformed source identities and excluded relative names fail closed',()=>{
 const a=doc('a.ts','function entry() {}');
 for(const bad of[{...a,hash:'0'.repeat(64)},{...a,path:'/other/a.ts'},{...a,root:'relative'},{...a,symlink:true},{...a,symbolicLink:true},{...a,kind:'wiki'},{...a,text:undefined},{...a,root:'/project\n',path:'/project\n/a.ts'}])assert.equal(map([bad]),null);
 for(const relative of['../a.ts','a/../b.ts','a//b.ts','a\\b.ts','.hidden/a.ts','src/credential.ts','src/private-key/a.ts','node_modules/a.ts','reports/a.ts','target/a.rs','x\ta.ts'])assert.equal(map([doc(relative,a.text)]),null,relative);
 assert.equal(map([a,a]),null);assert.equal(map([a,{...doc('b.ts',a.text),root:'/other',path:'/other/b.ts'}]),null);
 assert.equal(map(Array(5001).fill(a)),null);
});
test('unsupported references and malformed syntax do not become declarations',()=>{
 assert.equal(map([doc('README.md','function fake() {}'),doc('a.py','def entry(): pass')]),null);
 assert.equal(map([doc('broken.ts','function entry( {')]),null);
 assert.equal(map([]),null);assert.equal(module.sourceSymbolMap(null),null);
});
test('CRLF and surrogate pairs preserve physical declaration bounds without bodies',()=>{
 const a=doc('한글/main.ts','// 😀\r\nexport function execute() {\r\n return "가";\r\n}\r\n');const out=map([a]);
 assert.deepEqual(out.files[0].symbols,[{name:'execute',start:2,end:4}]);assert.equal(out.truncated,false);assert.equal(JSON.stringify(out).includes('return'),false);
});
test('upstream warnings and truncation remain visible and file counts cover only found declarations',()=>{
 const docs=[doc('a.ts','function entry() {}'),doc('config.json','{}'),doc('empty.rs','// no function')];
 for(const extra of[{truncated:true},{warnings:['partial']}]){const out=map(docs,{},extra);assert.equal(out.indexedFiles,1);assert.equal(out.listedFiles,1);assert.equal(out.truncated,true);}
});

test('sixteen short files fit while seventeenth is omitted and input remains unchanged',()=>{
 const docs=Array.from({length:17},(_,i)=>doc(String(i).padStart(2,'0')+'.ts','function a() {}'));
 const before=JSON.stringify(docs),out=map(docs);
 assert.equal(out.listedFiles,16);assert.equal(out.indexedFiles,17);assert.equal(out.truncated,true);assert.equal(JSON.stringify(docs),before);assert.ok(Buffer.byteLength(JSON.stringify(out))<=1536);
});
