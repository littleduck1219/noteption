import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {retrieveMemory} from '../lib/retrieval.mjs';
const queries=['retention expiry capacity','restore'];
function fixture(t){
 const home=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'noteption-novel-reserve-')));t.after(()=>fs.rmSync(home,{recursive:true,force:true}));const source=path.join(home,'source'),storage=path.join(home,'knowledge'),wiki=path.join(storage,'Projects/Backup');
 for(const dir of[source,wiki,path.join(home,'.noteption')])fs.mkdirSync(dir,{recursive:true});
 fs.writeFileSync(path.join(home,'.noteption/projects.json'),JSON.stringify([{id:'backup',name:'Backup',projectPath:source,storageRoot:storage,wikiRoot:wiki}]));fs.writeFileSync(path.join(home,'.noteption/config.json'),JSON.stringify({storage:{version:1,kind:'directory',root:storage,projectsRoot:'Projects',cheatsheetsRoot:'Cheatsheets',atlas:{enabled:false}}}));
 fs.writeFileSync(path.join(wiki,'Retention.md'),'# Policy\n\n## Retention\n\n'+('retention expiry policy preserves an operator checkpoint. ').repeat(4)+'\n\n## Capacity\n\n'+('capacity settings are documented separately with additional background. ').repeat(12)+'\n');
 fs.writeFileSync(path.join(wiki,'Recovery.md'),'# Recovery\n\nrestore requires a separately retained recovery snapshot.\n');
 fs.writeFileSync(path.join(source,'expiry.js'),'export function applyPolicy(bytes) {\n // retention expiry is checked before deletion.\n return bytes < readLimit();\n}\nfunction readLimit() { return 1000; }\n');
 for(let i=0;i<3;i++)fs.writeFileSync(path.join(source,`other${i}.js`),`export const value${i} = ${i};\n`);
 return{home,source,wiki,args:{home,projectPath:source,queries,mode:'mixed',format:'numbered',limit:4}};
}
const base=r=>{const {sourceProjectMap,sourceSymbolMap,calleeNavigation,calleeSnapshots,sourceNavigation,contextNavigation,...v}=r;return v;};
function verify(e){const raw=fs.readFileSync(e.path,'utf8');assert.equal(e.hash,createHash('sha256').update(raw).digest('hex'));assert.equal(e.numberedText.split('\n').map((line,i)=>i===e.end-e.start+1&&line===''?'':line.slice(`${e.start+i}: `.length)).join('\n'),raw.slice(e.offsets.from,e.offsets.to));}
for(const compound of['explicit','single'])for(const options of[{projectMap:false,callees:false},{projectMap:true,callees:false},{projectMap:true}])test(`optional expansion preserves fitting distinct facet originals (${compound}, ${JSON.stringify(options)})`,t=>{
 const f=fixture(t);if(compound==='single')f.args={...f.args,queries:undefined,query:queries.join(' ')};const small=retrieveMemory({...f.args,mode:'knowledge',budget:1500,limit:1,callees:false}).results.find(x=>x.path===path.join(f.wiki,'Retention.md'));
 const implementation=retrieveMemory({...f.args,mode:'code',budget:12000,limit:1,callees:false}).results[0];const recovery=retrieveMemory({...f.args,query:undefined,queries:['restore'],mode:'knowledge',budget:12000,limit:1,callees:false}).results[0];
 assert.ok(small&&implementation&&recovery,'fixture originals must be independently retrievable');assert.equal(implementation.role,'implementation');assert.equal(recovery.path,path.join(f.wiki,'Recovery.md'));
 let cases=0;
 for(const budget of[2500,2750,3000,3250,3500,3750,4000]){
  const result=retrieveMemory({...f.args,...options,budget});const proof={...base(result),results:[small,implementation,{...recovery,...(compound==='explicit'?{facetIds:['q2']}:{})}]};
  if(Buffer.byteLength(JSON.stringify(proof))>budget-160)continue;
  cases++;assert.ok(Buffer.byteLength(JSON.stringify(result))<=budget);
  assert.ok(result.results.some(x=>x.path===implementation.path&&x.role==='implementation'),`implementation at budget${budget}`);
  assert.ok(result.results.some(x=>x.path===recovery.path),`restore facet fits alongside original+protected implementation at budget${budget}`);
  for(const e of result.results)verify(e);
 }
 assert.ok(cases>0,'at least one exact final triplet fit proof required');
});

test('reservation selection is deterministic and duplicate source bodies stay unique',t=>{
 const f=fixture(t);fs.copyFileSync(path.join(f.wiki,'Recovery.md'),path.join(f.wiki,'Recovery-copy.md'));
 const args={...f.args,projectMap:true,budget:3500,callees:false};
 const comparable=value=>{const clone=structuredClone(value);delete clone.checkedAt;return clone;};
 const first=retrieveMemory(args),second=retrieveMemory(args);assert.deepEqual(comparable(first),comparable(second));
 assert.equal(first.results.filter(entry=>entry.numberedText.includes('restore requires')).length,1);
 assert.ok(Buffer.byteLength(JSON.stringify(first))<=3500);first.results.forEach(verify);
});

test('optional maps and helper originals retain a promised novel source reference',t=>{
 const f=fixture(t);for(const name of['Retention.md','Recovery.md'])fs.renameSync(path.join(f.wiki,name),path.join(f.source,name));
 const recovery=path.join(f.source,'Recovery.md');let cases=0;
 for(const budget of[3000,3250,3500,4000,4500,5000]){
  const args={...f.args,mode:'code',budget};const baseline=retrieveMemory({...args,projectMap:false,callees:false});const promised=baseline.results.find(entry=>entry.path===recovery);if(!promised)continue;
  cases++;
  for(const options of[{projectMap:true,callees:false},{projectMap:true}]){
   const result=retrieveMemory({...args,...options});assert.ok(result.results.some(entry=>entry.path===promised.path&&entry.hash===promised.hash&&entry.offsets.from===promised.offsets.from&&entry.offsets.to===promised.offsets.to));
   assert.ok(Buffer.byteLength(JSON.stringify(result))<=budget);result.results.forEach(verify);
  }
 }
 assert.ok(cases>0,'source reference must be admitted before exercising optional replacement');
});
test('a two-result limit retains the fitting role pair without promising a third original',t=>{
 const f=fixture(t);const result=retrieveMemory({...f.args,limit:2,budget:6000,callees:false});assert.equal(result.results.length,2);assert.ok(result.results.some(entry=>entry.role==='implementation'));assert.ok(result.results.some(entry=>entry.kind==='wiki'));assert.ok(Buffer.byteLength(JSON.stringify(result))<=6000);result.results.forEach(verify);
});

test('a promised source that changes before admission is rejected and its facet remains unresolved',t=>{
 const f=fixture(t),file=path.join(f.wiki,'Recovery.md'),read=fs.readFileSync;let reads=0;
 fs.readFileSync=function(target,...args){if(String(target)===file&&++reads===2)fs.writeFileSync(file,'# Recovery\nThis is a different snapshot.\n');return read.call(this,target,...args);};
 let result;try{result=retrieveMemory({...f.args,budget:3500,callees:false});}finally{fs.readFileSync=read;}
 assert.ok(reads>=2);assert.ok(!result.results.some(entry=>entry.path===file));assert.equal(result.facets.find(facet=>facet.id==='q2').returnedCandidates,0);assert.equal(result.truncated,true);assert.ok(result.warnings.some(warning=>warning.includes('Source changed')));result.results.forEach(verify);
});
