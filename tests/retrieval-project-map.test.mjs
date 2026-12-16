import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {retrieveMemory} from '../lib/retrieval.mjs';
function fixture(t){
 const home=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'noteption-map-api-')));t.after(()=>fs.rmSync(home,{recursive:true,force:true}));
 const source=path.join(home,'source'),storage=path.join(home,'knowledge'),wiki=path.join(storage,'Projects/X');
 for(const dir of[source,wiki,path.join(home,'.noteption'),path.join(source,'desktop/backend/src')])fs.mkdirSync(dir,{recursive:true});
 fs.writeFileSync(path.join(home,'.noteption/config.json'),JSON.stringify({storage:{version:1,root:storage,kind:'directory',projectsRoot:'Projects',cheatsheetsRoot:'Cheatsheets',atlas:{enabled:false}}}));
 fs.writeFileSync(path.join(home,'.noteption/projects.json'),JSON.stringify([{id:'x',name:'X',projectPath:source,wikiRoot:wiki,storageRoot:storage,central:true}]));
 fs.writeFileSync(path.join(source,'README.md'),'needle reference only');fs.writeFileSync(path.join(source,'desktop/backend/src/documents.rs'),'fn list_documents() {}');
 return{home,source,args:{home,projectPath:source,query:'needle',mode:'mixed',format:'numbered',budget:6000}};
}
test('opt-in map exposes deep indexed files as unread navigation and does not change ordinary retrieval',t=>{
 const f=fixture(t),normal=retrieveMemory(f.args),mapped=retrieveMemory({...f.args,projectMap:true});
 assert.equal(normal.sourceProjectMap,undefined);assert.equal(mapped.status,'MATCH');assert.equal(mapped.sourceProjectMap.evidence,false);assert.equal(mapped.sourceProjectMap.ranked,false);
 assert.ok(mapped.sourceProjectMap.directories.some(d=>d.path==='desktop/backend/src'&&d.files.includes('documents.rs')));
 assert.equal(mapped.roots.source,f.source);assert.ok(Buffer.byteLength(JSON.stringify(mapped))<=6000);assert.deepEqual(mapped.results.map(e=>e.hash),normal.results.map(e=>e.hash));
});
test('navigation map survives a lexical miss without fabricating a match or body',t=>{
 const f=fixture(t),r=retrieveMemory({...f.args,query:'unmatchedword',projectMap:true});assert.equal(r.status,'MISS');assert.deepEqual(r.results,[]);assert.ok(r.sourceProjectMap);assert.equal(r.sourceProjectMap.indexedFiles,2);
});
test('knowledge-only mode does not scan or expose a source project map',t=>{
 const f=fixture(t),r=retrieveMemory({...f.args,mode:'knowledge',projectMap:true});assert.equal(r.sourceProjectMap,undefined);assert.equal(r.roots.source,undefined);
});
test('map and originals share the encoded budget including minimum budgets',t=>{
 const f=fixture(t);
 for(const budget of[1500,2400,6000]){const r=retrieveMemory({...f.args,projectMap:true,budget});assert.ok(Buffer.byteLength(JSON.stringify(r))<=budget);if(r.sourceProjectMap)assert.ok(Buffer.byteLength(JSON.stringify(r.sourceProjectMap))<=Math.min(1536,Math.floor(budget/4)));}
});

test('mixed source discovery reserves a matching implementation among repeated reference chunks',t=>{
 const f=fixture(t);
 fs.writeFileSync(path.join(f.source,'README.md'),'# needle usage\n'+('needle usage reference.\n').repeat(45)+'\n# needle setup\n'+('needle setup reference.\n').repeat(45));
 fs.writeFileSync(path.join(f.source,'Guide.md'),'# needle guide\n'+('needle guide reference.\n').repeat(45));
 fs.writeFileSync(path.join(f.source,'desktop/backend/src/documents.rs'),'// needle policy\nfn list_documents() -> bool { false }');
 for(const projectMap of[false,true]){
  const r=retrieveMemory({...f.args,query:'needle 구현',projectMap});
  assert.ok(r.results.some(e=>e.role==='implementation'&&e.path.endsWith('documents.rs')),'matching implementation must not be crowded out by references');
  assert.ok(r.results.some(e=>e.role==='reference'));
  assert.ok(Buffer.byteLength(JSON.stringify(r))<=6000);
 }
});

test('optional map never displaces an implementation original that fits without it',t=>{
 const f=fixture(t);fs.unlinkSync(path.join(f.source,'README.md'));
 for(let i=0;i<64;i++)fs.writeFileSync(path.join(f.source,`unrelated${i}.rs`),'fn unrelated() {}');
 const file=path.join(f.source,'policy.py');fs.writeFileSync(file,'# needle\n'+'x'.repeat(1000));
 const args={...f.args,mode:'code',query:'needle implementation',budget:2400};
 const normal=retrieveMemory(args),mapped=retrieveMemory({...args,projectMap:true});
 const original=normal.results.find(e=>e.path===file);assert.ok(original);
 assert.equal(mapped.status,'MATCH');assert.deepEqual(mapped.results.find(e=>e.path===file),original);
 assert.ok(Buffer.byteLength(JSON.stringify(mapped))<=2400);
});

test('completed empty knowledge scan stays visible when evidence fills the response budget',t=>{
 const f=fixture(t);fs.writeFileSync(path.join(f.source,'README.md'),'# needle policy\n'+('needle policy usage detail.\n').repeat(70));
 for(let budget=1500;budget<=4000;budget+=17){
  const r=retrieveMemory({...f.args,budget});
  assert.deepEqual(r.knowledgeScope,{state:'empty-indexed-scope',complete:true,indexedDocuments:0},`completed scope metadata missing at budget ${budget}`);
  assert.ok(Buffer.byteLength(JSON.stringify(r))<=budget);
 }
});

test('project map exposes unread callable names for natural-language questions with no identifiers',t=>{
 const f=fixture(t);const file=path.join(f.source,'desktop/backend/src/documents.rs');
 fs.writeFileSync(file,'fn private_helper() {}\npub fn list_documents() { private_helper(); }\npub fn open_document() {}');
 const args={...f.args,query:'문서 목록과 열기를 확인하려 합니다',projectMap:true};const result=retrieveMemory(args);
 assert.equal(result.sourceSymbolMap.rootId,'source');assert.equal(result.sourceSymbolMap.binding,'syntax-declarations');assert.equal(result.sourceSymbolMap.ranked,false);assert.equal(result.sourceSymbolMap.evidence,false);
 const item=result.sourceSymbolMap.files.find(x=>x.file==='desktop/backend/src/documents.rs');assert.ok(item);
 assert.deepEqual(item.symbols.map(x=>x.name),['list_documents','open_document']);assert.deepEqual(item.symbols.map(x=>x.start),[2,3]);
 assert.ok(result.sourceProjectMap);assert.ok(!JSON.stringify(result.sourceSymbolMap).includes('private_helper();'));
 assert.ok(Buffer.byteLength(JSON.stringify(result))<=6000);assert.equal(result.answerVerified,false);
 assert.equal(retrieveMemory({...args,projectMap:false}).sourceSymbolMap,undefined);
});
test('symbol and file maps share metadata cap while preserving ordinary accepted originals',t=>{
 const f=fixture(t);for(let i=0;i<18;i++)fs.writeFileSync(path.join(f.source,`module_${i}.ts`),`export function lookup_${i}() { return ${i}; }`);
 for(const budget of[1500,2400,4000,6000]){
  const r=retrieveMemory({...f.args,projectMap:true,budget});assert.ok(Buffer.byteLength(JSON.stringify(r))<=budget);
  if(r.sourceSymbolMap){const metadata={sourceSymbolMap:r.sourceSymbolMap,...(r.sourceProjectMap?{sourceProjectMap:r.sourceProjectMap}:{})};assert.ok(Buffer.byteLength(JSON.stringify(metadata))<=Math.min(1536,Math.floor(budget/4)));}
 }
});
