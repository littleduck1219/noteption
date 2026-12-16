import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {retrieveMemory} from '../lib/retrieval.mjs';

const facets=['zinc gateway quota','amber gateway delivery','silver gateway audit','cobalt gateway retry'];
function fixture(t){
 const home=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'noteption-reserved-pair-')));t.after(()=>fs.rmSync(home,{recursive:true,force:true}));
 const source=path.join(home,'source'),storage=path.join(home,'knowledge'),wiki=path.join(storage,'Projects/Dispatch');
 for(const p of[source,wiki,path.join(home,'.noteption')])fs.mkdirSync(p,{recursive:true});
 fs.writeFileSync(path.join(home,'.noteption/config.json'),JSON.stringify({storage:{version:1,root:storage,kind:'directory',projectsRoot:'Projects',cheatsheetsRoot:'Cheatsheets',atlas:{enabled:false}}}));
 fs.writeFileSync(path.join(home,'.noteption/projects.json'),JSON.stringify([{id:'dispatch',name:'Dispatch',projectPath:source,wikiRoot:wiki,storageRoot:storage,central:true}]));
 const sections=facets.map((facet,i)=>`## ${facet}\n\n${facet} describes the documented dispatch procedure. ${('The documented procedure retains an operator checklist. ').repeat(9)}\n\n## Background ${i}\n\n${('unrelated background text without the requested terms. ').repeat(35)}\n`);
 fs.writeFileSync(path.join(source,'README.md'),'# Gateway guide\n\n'+sections.join('\n'));
 const implementation='export function dispatchGateway(input: Uint8Array) {\n // gateway processing validates the dispatch data.\n'+(' // implementation detail keeps the transport state unchanged.\n'.repeat(22))+' return input.byteLength;\n}\n';
 fs.writeFileSync(path.join(source,'dispatch.ts'),implementation);
 return{source,args:{home,projectPath:source,queries:facets,mode:'code',format:'numbered',limit:6}};
}
function withoutOptionalMetadata(result){
 const {sourceProjectMap,sourceSymbolMap,calleeNavigation,calleeSnapshots,...ordinary}=result;return ordinary;
}
for(const projectMap of[false,true])test(`an admitted reference preserves its fitting reserved implementation across facet interleaving (map=${projectMap})`,t=>{
 const f=fixture(t);let fittingPairs=0;
 for(const budget of[3000,3500,4000,4500,5000,5500,6000]){
  const actual=retrieveMemory({...f.args,budget,projectMap,callees:false});
  assert.ok(Buffer.byteLength(JSON.stringify(actual))<=budget);
  const first=actual.results[0];if(!first||first.role!=='reference')continue;
  const onlyFirstFacet=retrieveMemory({...f.args,queries:undefined,query:facets[0],limit:2,budget:6000,callees:false});
  const implementation=onlyFirstFacet.results.find(entry=>entry.role==='implementation');if(!implementation)continue;
  assert.equal(first.path,path.join(f.source,'README.md'));assert.equal(implementation.path,path.join(f.source,'dispatch.ts'));
  // Account conservatively for every facet ID before claiming the pair fits.
  const ids=actual.facets.map(facet=>facet.id);
  const pair={...withoutOptionalMetadata(actual),results:[{...first,facetIds:ids},{...implementation,facetIds:ids}]};
  if(Buffer.byteLength(JSON.stringify(pair))>budget-128)continue;
  fittingPairs++;
  assert.ok(actual.results.some(entry=>entry.role==='implementation'&&entry.path===implementation.path),`budget${budget}: later references consumed space reserved for an implementation that fits with the admitted first document`);
  assert.equal(actual.answerVerified,false);
 }
 assert.ok(fittingPairs>0,'fixture must demonstrate an encoded first-document/implementation pair within the tested budgets');
});
