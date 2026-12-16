import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {queryMemory,retrieveMemory} from '../lib/retrieval.mjs';

function fixture(t,{external=false}={}) {
 const home=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'noteption-optional-reference-')));
 t.after(()=>fs.rmSync(home,{recursive:true,force:true}));
 const root=path.join(home,'knowledge'),wiki=path.join(root,'Projects/Example'),profile=path.join(home,'.noteption');
 for(const dir of [wiki,profile])fs.mkdirSync(dir,{recursive:true});
 const shared=external?path.join(home,'missing-shared'):path.join(root,'Cheatsheets');
 fs.writeFileSync(path.join(wiki,'Policy.md'),'# alphaqueue\n\nThe current policy is bounded.\n');
 fs.writeFileSync(path.join(profile,'projects.json'),JSON.stringify([{id:'p1',name:'Example',slug:'example',projectPath:'',wikiRoot:wiki,storageRoot:root,central:true}]));
 fs.writeFileSync(path.join(profile,'config.json'),JSON.stringify({storage:{version:1,root,kind:'directory',projectsRoot:'Projects',cheatsheetsRoot:external?shared:'Cheatsheets',cheatsheetsSeparate:external,atlas:{enabled:false}}}));
 return {home,root,wiki,shared,profile,args:{home,project:'p1',query:'alphaqueue',mode:'knowledge'},relations(value){fs.mkdirSync(path.join(root,'.noteption'),{recursive:true});fs.writeFileSync(path.join(root,'.noteption/cheatsheet-links.json'),JSON.stringify(value));}};
}
const sharedWarnings=result=>result.warnings.filter(w=>w.startsWith('Shared references unavailable:'));

for(const [name,lookup] of [['query',queryMemory],['retrieve',retrieveMemory]]) {
 test(`${name} ignores an absent unlinked local shared folder`,t=>{
  const f=fixture(t),original=fs.lstatSync;let probes=0;
  t.mock.method(fs,'lstatSync',function(...args){if(path.resolve(String(args[0]))===f.shared)probes++;return original.apply(this,args);});
  const result=lookup(f.args);assert.equal(probes,1,'only existing createStorage validation probes the missing folder');
  assert.equal(result.status,'MATCH');assert.ok(result.results.every(r=>r.kind==='wiki'));
  assert.deepEqual(sharedWarnings(result),[]);
 });
 test(`${name} ignores another project's missing shared folder`,t=>{
  const f=fixture(t);f.relations({version:1,links:{'Cheatsheets/Other.md':['p2']}});
  const result=lookup(f.args);assert.equal(result.status,'MATCH');assert.deepEqual(sharedWarnings(result),[]);
 });
 test(`${name} reports a missing linked shared folder`,t=>{
  const f=fixture(t);f.relations({version:1,links:{'Cheatsheets/Shared.md':['p1']}});
  const result=lookup(f.args);assert.equal(result.status,'MATCH');assert.equal(sharedWarnings(result).length,1);
 });
 test(`${name} reports an explicitly requested missing shared folder`,t=>{
  const f=fixture(t),result=lookup({...f.args,scope:'cheatsheet'});
  assert.equal(result.status,'MISS');assert.equal(sharedWarnings(result).length,1);
 });
 test(`${name} keeps malformed relationship errors with a missing shared folder`,t=>{
  const f=fixture(t);f.relations({version:2,links:{}});
  const result=lookup(f.args);assert.match(sharedWarnings(result).join('\n'),/Invalid cheatsheet relationships/);
 });
 test(`${name} keeps symlinked relationship errors with a missing shared folder`,t=>{
  const f=fixture(t),outside=path.join(f.home,'outside');fs.mkdirSync(outside);fs.writeFileSync(path.join(outside,'cheatsheet-links.json'),'{"version":1,"links":{}}');fs.symlinkSync(outside,path.join(f.root,'.noteption'));
  const result=lookup(f.args);assert.match(sharedWarnings(result).join('\n'),/Symlink path is not allowed/);
 });
 test(`${name} still returns linked originals and excludes unrelated originals`,t=>{
  const f=fixture(t);fs.mkdirSync(f.shared);fs.writeFileSync(path.join(f.shared,'Shared.md'),'# alphaqueue\n\nLinked shared fact.');fs.writeFileSync(path.join(f.shared,'Other.md'),'# alphaqueue\n\nUnlinked fact.');f.relations({version:1,links:{'Cheatsheets/Shared.md':['p1'],'Cheatsheets/Other.md':['p2']}});
  const result=lookup({...f.args,budget:12000,limit:10});assert.deepEqual(sharedWarnings(result),[]);assert.ok(result.results.some(r=>r.kind==='cheatsheet'&&r.path.endsWith('Shared.md')));assert.ok(result.results.every(r=>!r.path.endsWith('Other.md')));
 });
}

for(const [name,lookup] of [['query',queryMemory],['retrieve',retrieveMemory]]) {
 test(`${name} retains unavailable external folder configuration errors even when unlinked`,t=>{
  const f=fixture(t,{external:true}),result=lookup(f.args);
  assert.equal(result.status,'MATCH');assert.match(sharedWarnings(result).join('\n'),/ENOENT/);
 });
 test(`${name} retains storage ownership errors even when unlinked`,t=>{
  const f=fixture(t),other=path.join(f.home,'other');fs.mkdirSync(other);
  const file=path.join(f.profile,'config.json'),config=JSON.parse(fs.readFileSync(file));config.storage.root=other;fs.writeFileSync(file,JSON.stringify(config));
  const result=lookup(f.args);assert.match(sharedWarnings(result).join('\n'),/different storage root/);
 });
}

for(const [name,lookup] of [['query',queryMemory],['retrieve',retrieveMemory]]) {
 test(`${name} leaves unlinked bodies unread and explicit scope still reads shared originals`,t=>{
  const f=fixture(t),sharedFile=path.join(f.shared,'Unlinked.md');fs.mkdirSync(f.shared);fs.writeFileSync(sharedFile,'# alphaqueue\n\nUnlinked shared body.');
  const original=fs.readFileSync;let reads=0;
  t.mock.method(fs,'readFileSync',function(...args){if(String(args[0])===sharedFile)reads++;return original.apply(this,args);});
  const project=lookup(f.args);assert.equal(project.status,'MATCH');assert.equal(reads,0);assert.ok(project.results.every(r=>r.kind==='wiki'));
  const shared=lookup({...f.args,scope:'cheatsheet'});assert.equal(shared.status,'MATCH');assert.ok(reads>0);assert.ok(shared.results.some(r=>r.path===sharedFile));
 });
}
