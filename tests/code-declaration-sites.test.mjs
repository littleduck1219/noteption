import test from 'node:test';
import assert from 'node:assert/strict';
import { codeDeclarationSites } from '../lib/code-context.mjs';
const doc=(text,relative='sample.ts')=>({text,relative});
test('keeps distinct block declarations inside one callable and caps each name at two',()=>{
 const d=doc('function outer() { { let same=1; } { let same=2; } { let same=3; } }');
 const sites=codeDeclarationSites(d,['same']);
 assert.equal(sites.length,2);
 assert.notEqual(sites[0].from,sites[1].from);
 for(const site of sites){assert.match(d.text.slice(site.from,site.to),/^same=[123]$/);assert.equal(site.owner,'outer');assert.equal(site.callable,false);}
});
test('returns exact function, const and arrow declaration spans and exact case',()=>{
 const d=doc('function Alpha() {}\nconst beta=1;\nconst gamma=()=>2;');
 const sites=codeDeclarationSites(d,['Alpha','beta','gamma','alpha']);
 assert.deepEqual(sites.map(s=>s.name).sort(),['Alpha','beta','gamma']);
 assert.deepEqual(Object.keys(sites[0]).sort(),['callable','from','name','owner','to']);
 assert.equal(d.text.slice(...[sites.find(s=>s.name==='beta').from,sites.find(s=>s.name==='beta').to]),'beta=1');
 assert.equal(sites.find(s=>s.name==='gamma').callable,true);
});
test('preserves original UTF16 offsets, BOM and CRLF',()=>{
 const prefix='\ufeff// 🦆 한글\r\n';const d=doc(prefix+'function target() {}\r\n');
 assert.deepEqual(codeDeclarationSites(d,['target']),[{name:'target',from:prefix.length,to:prefix.length+20,owner:null,callable:true}]);
});
test('supports valid Rust declarations and excludes invalid declarations',()=>{
 const d=doc('fn target() {}\nconst COUNT: i32 = 1;','sample.rs');
 const sites=codeDeclarationSites(d,['target','COUNT']);
 assert.equal(sites.length,2);
 assert.equal(d.text.slice(sites[0].from,sites[0].to),'fn target() {}');
 assert.equal(sites[1].callable,false);
 assert.deepEqual(codeDeclarationSites(doc('fn broken( {','bad.rs'),['broken']),[]);
});
test('rejects unsupported and unavailable syntax without guessing',()=>{
 assert.deepEqual(codeDeclarationSites(doc('function target() {}','sample.md'),['target']),[]);
 assert.deepEqual(codeDeclarationSites(doc('function target( {'),['target']),[]);
 assert.deepEqual(codeDeclarationSites(null,['target']),[]);
 assert.deepEqual(codeDeclarationSites({relative:'sample.ts'},['target']),[]);
});
test('validates bounded ASCII identifier inputs without reading source paths',()=>{
 const d=doc('const target=1;','/nonexistent/no-file.ts');
 assert.equal(codeDeclarationSites(d,['target']).length,1);
 for(const names of [null,'target',[],Array(33).fill('target'),['a'.repeat(129)],['bad-name'],['한글'],[3]])assert.throws(()=>codeDeclarationSites(d,names),/identifier|names/i);
 assert.equal(codeDeclarationSites(d,['target','target']).length,1);
});

test('top-level filtering precedes the two-site cap and preserves the default inventory',()=>{
 const d=doc('function helper() {}\nfunction helper() {}\nfunction other() { function helper() {} }\nfunction run() { helper(); }','sample.js');
 const normal=codeDeclarationSites(d,['helper']);
 assert.equal(normal.length,2);assert.deepEqual(normal.map(s=>s.owner),['other',null]);
 assert.deepEqual(codeDeclarationSites(d,['helper'],{topLevelOnly:false}),normal);
 const sites=codeDeclarationSites(d,['helper'],{topLevelOnly:true});assert.equal(sites.length,2);assert.ok(sites.every(s=>s.owner===null));
 assert.deepEqual(sites.map(s=>s.from).sort((a,b)=>a-b),[0,d.text.indexOf('function helper()',1)]);
 assert.deepEqual(Object.keys(sites[0]).sort(),['callable','from','name','owner','to']);
});

test('top-level option is a strict boolean and excludes existing Rust lexical owners before capping',()=>{
 const d=doc('fn other() { fn helper() {} }\nimpl Thing { fn helper() {} }\nfn helper() {}','sample.rs');
 const normal=codeDeclarationSites(d,['helper']);assert.deepEqual(normal.map(s=>s.owner),['other','Thing']);
 const sites=codeDeclarationSites(d,['helper'],{topLevelOnly:true});assert.equal(sites.length,1);assert.equal(sites[0].owner,null);assert.equal(sites[0].from,d.text.lastIndexOf('fn helper()'));
 assert.deepEqual(codeDeclarationSites(d,['helper']),normal);
 for(const topLevelOnly of ['true',1,0,null])assert.throws(()=>codeDeclarationSites(d,['helper'],{topLevelOnly}),/topLevelOnly.*boolean/i);
});
