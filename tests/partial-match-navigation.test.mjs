import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {retrieveMemory} from '../lib/retrieval.mjs';
function fixture(t){
 const home=fs.mkdtempSync(path.join(os.tmpdir(),'noteption-partial-'));
 t.after(()=>fs.rmSync(home,{recursive:true,force:true}));
 const root=path.join(home,'knowledge'),wiki=path.join(root,'Projects/P'),source=path.join(home,'source');
 for(const p of [wiki,source,path.join(home,'.noteption'),path.join(root,'Cheatsheets')])fs.mkdirSync(p,{recursive:true});
 fs.writeFileSync(path.join(home,'.noteption/config.json'),JSON.stringify({storage:{version:1,root,kind:'directory',projectsRoot:'Projects',cheatsheetsRoot:'Cheatsheets',atlas:{enabled:false}}}));
 const registry=path.join(home,'.noteption/projects.json');
 fs.writeFileSync(registry,JSON.stringify([{id:'p',name:'P',projectPath:source,storageRoot:root,wikiRoot:wiki}]));
 const put=(name,text)=>fs.writeFileSync(path.join(wiki,name),text);
 return {home,root,wiki,source,registry,put};
}
function run(f,extra={}){return retrieveMemory({home:f.home,project:'p',mode:'knowledge',query:'currencyneedle 검증',format:'numbered',budget:6000,...extra});}
function small(f){f.put('policy.md','currencyneedle: manual approval is required.\n');f.put('check.md','Observed 20 inputs locally.\n');f.put('limits.md','Negative inputs were not exercised.\n');}
test('a MATCH without an explicit requested role does not preload even a tiny corpus',t=>{
 const f=fixture(t);small(f);assert.equal(run(f,{query:'currencyneedle'}).navigationSnapshots,undefined);
});
test('already represented role hints do not imply additional whole-corpus loading',t=>{
 const f=fixture(t);f.put('Verification.md','currencyneedle: one local observation.\n');f.put('other.md','No related information.\n');
 assert.equal(run(f).navigationSnapshots,undefined);
});
test('a large scope cannot be shrunk into the tiny-corpus exception',t=>{
 const f=fixture(t);small(f);f.put('noise.md','Unrelated contact.\n');assert.equal(run(f).navigationSnapshots,undefined);
});
test('partial code matches do not gain knowledge snapshots in explicit code mode',t=>{
 const f=fixture(t);small(f);fs.writeFileSync(path.join(f.source,'app.ts'),'export const currencyneedle = 1;\n');
 const r=run(f,{mode:'code'});assert.equal(r.status,'MATCH');assert.equal(r.navigationSnapshots,undefined);
});
test('missing-role hints preserve accepted originals and source navigation under budget',t=>{
 const f=fixture(t);small(f);fs.writeFileSync(path.join(f.source,'app.ts'),'const x=1;\n');
 const r=run(f,{budget:1500});assert.equal(r.status,'MATCH');assert.equal(r.results[0].relativePath,'policy.md');assert.ok(r.sourceNavigation);assert.equal(r.navigationSnapshots,undefined);assert.ok(Buffer.byteLength(JSON.stringify(r))<=1500);
});
test('MATCH never auto-appends either oversized or smaller unrelated originals',t=>{
 const f=fixture(t);f.put('policy.md','currencyneedle: selected policy.\n');f.put('a.md','Observed '+ 'x'.repeat(2050));f.put('b.md','A smaller alternative.\n');
 const r=run(f);assert.equal(r.status,'MATCH');assert.equal(r.navigationSnapshots,undefined);
});
for(const represented of [false,true])test(`${represented?'already represented':'no requested'} role avoids rebuilding hub navigation on MATCH`,t=>{
 const f=fixture(t);f.put(represented?'Verification.md':'Policy.md','currencyneedle value is 1.\n');f.put('Index.md','HUB_NAV_SENTINEL [[Policy]]\n');
 const original=String.prototype.matchAll;let calls=0;
 try{String.prototype.matchAll=function(...args){if(String(this).includes('HUB_NAV_SENTINEL'))calls++;return original.apply(this,args);};
  const r=run(f,{query:represented?'currencyneedle 검증':'currencyneedle'});assert.equal(r.status,'MATCH');assert.equal(r.navigationSnapshots,undefined);assert.equal(calls,0);
 }finally{String.prototype.matchAll=original;}
});
test('an accepted source Markdown verification record avoids redundant memory supplementation',t=>{
 const f=fixture(t);f.put('Index.md','HUB_NAV_SENTINEL [[Other]]\n');f.put('Other.md','Unrelated contact.\n');
 fs.writeFileSync(path.join(f.source,'check.md'),'# Validation\ncurrencyneedle: observed only staging.\n');
 const original=String.prototype.matchAll;let calls=0;
 try{String.prototype.matchAll=function(...args){if(String(this).includes('HUB_NAV_SENTINEL'))calls++;return original.apply(this,args);};
  const r=run(f,{mode:'auto'});assert.equal(r.status,'MATCH');assert.ok(r.results.some(e=>e.kind==='code'&&e.relativePath==='check.md'));assert.equal(r.navigationSnapshots,undefined);assert.equal(calls,0);
 }finally{String.prototype.matchAll=original;}
});
test('native code mentioning validation does not stand in for a recorded verification document',t=>{
 const f=fixture(t);f.put('Verification.md','Only staging was observed.\n');f.put('Other.md','Unrelated contact.\n');
 fs.writeFileSync(path.join(f.source,'app.ts'),'// Validation helper\nexport const currencyneedle = 1;\n');
 const r=run(f,{mode:'auto'});assert.equal(r.status,'MATCH');assert.ok(r.results.some(e=>e.kind==='code'));assert.equal(r.navigationSnapshots,undefined);assert.ok(r.knowledgeNavigation.files.some(x=>x.relativePath==='Verification.md'));
});

for(const mode of ['mixed','auto'])test(`${mode} implementation match points to a missing verification document without preloading it`,t=>{
 const f=fixture(t);
 f.put('Check.md','# Validation\nOnly the staging route was observed.\n');
 f.put('Noise.md','Unrelated contacts.\n');f.put('Other.md','Shift schedule.\n');f.put('More.md','Office addresses.\n');
 fs.writeFileSync(path.join(f.source,'app.ts'),'export const currencyneedle = 1;\n');
 const query=mode==='auto'?'currencyneedle JSON schema keys implementation cause verification':'currencyneedle implementation verification';
 const r=run(f,{mode,query});
 assert.equal(r.status,'MATCH');assert.equal(r.route.selected,'mixed');
 if(mode==='auto')assert.equal(r.route.preferred,'code');
 assert.ok(r.results.some(e=>e.kind==='code'&&e.relativePath==='app.ts'));
 assert.equal(r.navigationSnapshots,undefined);assert.ok(r.knowledgeNavigation.files.some(x=>x.relativePath==='Check.md'));
 assert.equal(r.answerVerified,false);
 assert.ok(Buffer.byteLength(JSON.stringify(r))<=6000);
});
test('explicit mixed role supplementation preserves code evidence under a tight budget',t=>{
 const f=fixture(t);f.put('Check.md','# Validation\nOnly the staging route was observed. '+ 'x'.repeat(1500)+'\n');
 fs.writeFileSync(path.join(f.source,'app.txt'),'currencyneedle = 1.\n');
 const r=run(f,{mode:'mixed',query:'currencyneedle implementation verification',budget:2200});
 assert.equal(r.status,'MATCH');assert.ok(r.results.some(e=>e.relativePath==='app.txt'));
 assert.equal(r.navigationSnapshots,undefined);assert.ok(Buffer.byteLength(JSON.stringify(r))<=2200);
});
