import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {retrieveMemory} from '../lib/retrieval.mjs';
import {renderEvidenceContext} from '../lib/hook-evidence.mjs';
function fixture(t,{gap=false}={}){
 const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'noteption-guard-retrieve-')));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const home=path.join(root,'profile'),source=path.join(root,'source'),storage=path.join(root,'storage'),wiki=path.join(storage,'Projects/A');for(const p of[home+'/.noteption',source,wiki])fs.mkdirSync(p,{recursive:true});
 fs.writeFileSync(home+'/.noteption/config.json',JSON.stringify({storage:{version:1,kind:'directory',root:storage,projectsRoot:'Projects',cheatsheetsRoot:'Cheatsheets',atlas:{enabled:false}}}));fs.writeFileSync(home+'/.noteption/projects.json',JSON.stringify([{id:'p',name:'P',projectPath:source,wikiRoot:wiki,storageRoot:storage}]));
 const padding=Array.from({length:240},(_,i)=>` const filler${i} = ${i};\n`).join('');
 const text='// 🦆 original\nexport function dispatch(mode, source) {\n'+(gap?'':padding)+" if (mode !== 'knowledge') {\n"+(gap?padding:'')+'  if (!source) {\n   return emitCancellation();\n  }\n }\n}\n';
 fs.writeFileSync(source+'/route.ts',text);return{home,source,storage,wiki,text,args:{home,projectPath:source,query:'emitCancellation',mode:'code',format:'numbered',limit:1,budget:6000}};
}
function restore(entry){return entry.numberedText.split('\n').map((line,i,all)=>i===all.length-1&&line===''?'':line.slice(`${entry.start+i}: `.length)).join('\n');}
test('a selected clipped call includes its enclosing route and source guards when original bytes fit',t=>{
 const f=fixture(t),r=retrieveMemory(f.args);assert.equal(r.status,'MATCH');assert.equal(r.results.length,1);const e=r.results[0];assert.match(e.numberedText,/if \(mode !== 'knowledge'\)/);assert.match(e.numberedText,/if \(!source\)/);assert.match(e.numberedText,/return emitCancellation/);assert.equal(restore(e),f.text.slice(e.offsets.from,e.offsets.to));assert.ok(!r.requirements.includes('code-guard-context-incomplete'));assert.ok(Buffer.byteLength(JSON.stringify(r))<=6000);
});
test('distant control prefix stays unread with an omission signal and exact missing locations',t=>{
 const f=fixture(t,{gap:true}),r=retrieveMemory(f.args);assert.equal(r.status,'MATCH');assert.equal(r.results.length,1);assert.ok(r.requirements.includes('code-guard-context-incomplete'));assert.equal(r.truncated,true);assert.match(r.results[0].numberedText,/return emitCancellation/);assert.ok(!r.results[0].numberedText.includes("mode !== 'knowledge'"));assert.ok(r.contextNavigation?.sections.length);assert.equal(r.contextNavigation.ranked,false);
 const pointer=r.contextNavigation.sections.find(s=>f.text.slice(s.offsets.from,s.offsets.to).includes("mode !== 'knowledge'"));assert.ok(pointer);assert.equal(pointer.path,path.join(f.source,'route.ts'));assert.equal(pointer.start,f.text.slice(0,pointer.offsets.from).split('\n').length);assert.equal(pointer.end,f.text.slice(0,pointer.offsets.to-1).split('\n').length);assert.ok(Buffer.byteLength(JSON.stringify(r))<=6000);
});
test('guard recovery retains another requested original and each original snapshot remains exact',t=>{
 const f=fixture(t);fs.writeFileSync(f.source+'/other.ts','export function keepOther() { return 917; }\n');const r=retrieveMemory({...f.args,query:undefined,queries:['emitCancellation','keepOther'],limit:2});assert.equal(r.results.length,2);assert.ok(r.results.some(e=>e.path.endsWith('/other.ts')));assert.ok(r.results.some(e=>e.path.endsWith('/route.ts')&&e.numberedText.includes("mode !== 'knowledge'")));for(const e of r.results)assert.equal(restore(e),fs.readFileSync(e.path,'utf8').slice(e.offsets.from,e.offsets.to));assert.ok(r.facets.every(f=>f.returnedCandidates>0));
});
test('ordinary knowledge prose and complete source scopes do not invent missing code guards',t=>{
 const f=fixture(t);fs.writeFileSync(f.wiki+'/note.md',"# emitCancellation\nAn example string is if (mode !== 'knowledge').\n");const knowledge=retrieveMemory({...f.args,mode:'knowledge'});assert.equal(knowledge.status,'MATCH');assert.ok(!knowledge.requirements.includes('code-guard-context-incomplete'));assert.equal(knowledge.contextNavigation,undefined);
 fs.writeFileSync(f.source+'/route.ts',"function dispatch(mode) { if (mode) return emitCancellation(); }\n");const small=retrieveMemory(f.args);assert.ok(!small.requirements.includes('code-guard-context-incomplete'));assert.equal(small.contextNavigation,undefined);
});

test('known missing control context reaches the actual evidence formatter without dropping its original',t=>{
 const f=fixture(t,{gap:true}),r=retrieveMemory(f.args),context=renderEvidenceContext(r,{lookupLine:'Lookup: inspect original'});assert.ok(context);assert.match(context.split('\n')[0],/enclosing source control prefixes are omitted/);assert.match(context,/return emitCancellation/);assert.ok(Buffer.byteLength(context)<4096);
});

test('missing guards remain signalled across response budgets and both source text formats',t=>{
 const f=fixture(t,{gap:true});let returned=0;
 for(const format of['json','numbered'])for(const budget of[1500,1800,2200,3000,4096,6000]){
  const r=retrieveMemory({...f.args,format,budget});assert.ok(Buffer.byteLength(JSON.stringify(r))<=budget);assert.equal(r.answerVerified,false);
  if(!r.results.length)continue;returned++;assert.ok(r.requirements.includes('code-guard-context-incomplete'));assert.equal(r.truncated,true);
  for(const e of r.results){const original=format==='json'?e.text:restore(e);assert.equal(original,f.text.slice(e.offsets.from,e.offsets.to));}
 }
 assert.ok(returned>=2);
});
