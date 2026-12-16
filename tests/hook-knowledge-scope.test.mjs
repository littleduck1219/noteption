import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {promptEvidenceContext,renderEvidenceContext} from '../lib/hook-evidence.mjs';
import {emptyKnowledgeSourceMap} from '../lib/retrieval.mjs';
const REVIEW='Per part, state inputs/domains, ordered checks/rejections, per-object defaults/limits and outcomes; include unit steps and guard-qualified operator effects. Cite premises. Reuse originals.';
const SCOPE='Knowledge roots relative to source root (wiki; linked cheatsheets only): ';
function fixture(t,{same=false,long=false}={}){
 const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'noteption-scope-')));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));const home=path.join(root,'profile'),source=path.join(root,'source'),storage=same?root:path.join(root,'storage'),wiki=same?source:path.join(storage,'Projects/A'),cheat=path.join(storage,'Cheatsheets');
 for(const p of[home+'/.noteption',source,wiki,cheat,storage+'/.noteption'])fs.mkdirSync(p,{recursive:true});
 fs.writeFileSync(home+'/.noteption/projects.json',JSON.stringify([{id:'p',name:'P',projectPath:source,storageRoot:storage,wikiRoot:wiki}]));fs.writeFileSync(home+'/.noteption/config.json',JSON.stringify({storage:{version:1,kind:'directory',root:storage,projectsRoot:'Projects',cheatsheetsRoot:'Cheatsheets',atlas:{enabled:false}}}));
 for(let i=0;i<(long?100:4);i++)fs.writeFileSync(path.join(source,i+(long?'x'.repeat(60):'')+'.ts'),'export const value=1;\n');
 const payload={hook_event_name:'UserPromptSubmit',cwd:source,prompt:'source implementation'};return {root,home,source,storage,wiki,cheat,payload,opts:{home,cwd:source,actualHome:home,projectMap:true}};
}
const scope=ctx=>JSON.parse(ctx.split('\n').find(l=>l.startsWith(SCOPE)).slice(SCOPE.length));
test('confirmed empty scope prints exact relative wiki and only linked shared roots with no body reads',t=>{
 const f=fixture(t),read=fs.readFileSync;fs.readFileSync=function(p,...args){if(String(p).startsWith(f.source+'/'))throw Error('extra source body read');return read.call(this,p,...args);};
 try{let ctx=promptEvidenceContext(f.payload,f.opts);assert.deepEqual(scope(ctx),{wiki:path.relative(f.source,f.wiki)});assert.ok(!ctx.includes(REVIEW));assert.ok(Buffer.byteLength(ctx)<2400);
  fs.writeFileSync(f.storage+'/.noteption/cheatsheet-links.json',JSON.stringify({version:1,links:{'Cheatsheets/missing.md':['p']}}));ctx=promptEvidenceContext(f.payload,f.opts);assert.deepEqual(scope(ctx),{wiki:path.relative(f.source,f.wiki),linkedCheatsheets:path.relative(f.source,f.cheat)});
 }finally{fs.readFileSync=read;}
});
test('linked shared scope excludes unrelated project originals without global absence claims',t=>{
 const f=fixture(t);fs.writeFileSync(path.join(f.cheat,'UNRELATED.md'),'PRIVATE_UNRELATED_PROJECT_BODY');
 fs.writeFileSync(f.storage+'/.noteption/cheatsheet-links.json',JSON.stringify({version:1,links:{'Cheatsheets/missing.md':['p'],'Cheatsheets/UNRELATED.md':['other-project']}}));
 const ctx=promptEvidenceContext(f.payload,f.opts);assert.ok(ctx.includes('Source navigation only:'));assert.deepEqual(scope(ctx),{wiki:path.relative(f.source,f.wiki),linkedCheatsheets:path.relative(f.source,f.cheat)});assert.ok(ctx.includes('not global absence'));assert.ok(!ctx.includes('PRIVATE_UNRELATED_PROJECT_BODY'));assert.ok(!ctx.includes('UNRELATED.md'));
});
test('external absolute shared folder retains authoritative relative round trip and link filtering',t=>{
 const f=fixture(t),external=fixture(t).cheat;fs.writeFileSync(path.join(external,'UNRELATED.md'),'PRIVATE_EXTERNAL_UNRELATED_BODY');
 const config=JSON.parse(fs.readFileSync(f.home+'/.noteption/config.json','utf8'));config.storage.cheatsheetsRoot=external;fs.writeFileSync(f.home+'/.noteption/config.json',JSON.stringify(config));
 fs.writeFileSync(f.storage+'/.noteption/cheatsheet-links.json',JSON.stringify({version:1,links:{['external:'+path.join(external,'missing.md')]:['p'],['external:'+path.join(external,'UNRELATED.md')]:['other-project']}}));
 const ctx=promptEvidenceContext(f.payload,f.opts);assert.ok(ctx);assert.ok(ctx.includes('Source navigation only:'));const printed=scope(ctx);assert.equal(printed.linkedCheatsheets,path.relative(f.source,external));assert.equal(path.resolve(f.source,printed.linkedCheatsheets),external);assert.ok(!ctx.includes('PRIVATE_EXTERNAL_UNRELATED_BODY'));assert.ok(ctx.includes('not global absence'));
});
test('wiki same as source is represented by dot',t=>{const f=fixture(t,{same:true});assert.equal(scope(promptEvidenceContext(f.payload,f.opts)).wiki,'.');});
test('long unread map is copied and trimmed after complete scope and review instructions',t=>{
 const f=fixture(t,{long:true}),before=emptyKnowledgeSourceMap({home:f.home,projectPath:f.source}),saved=JSON.stringify(before);const ctx=promptEvidenceContext(f.payload,f.opts);assert.ok(ctx.includes(SCOPE));assert.ok(!ctx.includes(REVIEW));assert.ok(Buffer.byteLength(ctx)<2400);const line=ctx.split('\n').find(l=>l.startsWith('Unread source paths: '));const map=JSON.parse(line.slice(line.indexOf('{'))).sourceProjectMap;assert.ok(map.listedFiles>=1);assert.equal(map.indexedFiles,100);assert.equal(map.truncated,true);assert.equal(JSON.stringify(before),saved);
});
test('nonempty knowledge keeps originals and no empty-scope line',t=>{
 const f=fixture(t);fs.writeFileSync(path.join(f.wiki,'note.md'),'# source implementation\n\nKnowledge content remains.\n');const ctx=promptEvidenceContext(f.payload,f.opts);assert.ok(ctx.startsWith('NOTEPTION originals'));assert.ok(ctx.includes('Knowledge content remains'));assert.ok(!ctx.includes(SCOPE));
});
test('compact framing retains originals without a task-specific checklist',()=>{
 const original={path:'/public/file.ts',hash:'a'.repeat(64),citationRange:'1-1',citationScope:'full-file',numberedText:'1: '+ 'x'.repeat(1000),kind:'code'};const result={status:'MATCH',results:[original]};const lookupLine='Lookup: node /cli retrieve --query <full question>';
 const loose=renderEvidenceContext(result,{lookupLine,budget:4096});assert.ok(!loose.includes(REVIEW));const baseBytes=Buffer.byteLength(loose);const tight=renderEvidenceContext(result,{lookupLine,budget:baseBytes+1});assert.ok(tight);assert.ok(!tight.includes(REVIEW));assert.deepEqual(JSON.parse(loose.slice(loose.indexOf('\n[')+1)),JSON.parse(tight.slice(tight.indexOf('\n[')+1)));
});
test('pure scope formatter rejects malformed roots and performs no filesystem reads',async()=>{
 const moduleURL=new URL('../lib/hook-evidence.mjs',import.meta.url);let code=fs.readFileSync(fileURLToPath(moduleURL),'utf8');code=code.replace(/from '(\.\/[^']+)'/g,(_,p)=>`from '${new URL(p,moduleURL).href}'`);code+='\nexport {knowledgeRootsLine,emptyMapContext};';const {knowledgeRootsLine,emptyMapContext}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
 const read=fs.readFileSync;fs.readFileSync=()=>{throw Error('renderer filesystem read');};try{
  assert.ok(knowledgeRootsLine({roots:{source:'/source',wiki:'/wiki'}},'/source'));
  assert.equal(knowledgeRootsLine({roots:{source:'/source',wiki:'/wiki/'+ 'x'.repeat(800)}},'/source'),'');
  const result={roots:{source:'/source',wiki:'/wiki/'+ 'w'.repeat(450)},knowledgeScope:{state:'empty-indexed-scope',complete:true,indexedDocuments:0},sourceProjectMap:{rootId:'source',ranked:false,evidence:false,directories:[{path:'.',files:Array.from({length:16},(_,i)=>String(i).padStart(2,'0')+'x'.repeat(48)+'.ts')}],listedFiles:16,indexedFiles:16,truncated:false}};
  const saved=JSON.stringify(result),lookup='Lookup: node /candidate/'+ 'p'.repeat(400)+'/noteption.mjs retrieve --home /profile --mode code --format numbered --query <full question> --project-path /source';
  const context=emptyMapContext(result,lookup);assert.ok(context);assert.ok(Buffer.byteLength(context)<2400);assert.ok(context.includes(SCOPE));assert.ok(!context.includes(REVIEW));const mapLine=context.split('\n').find(x=>x.startsWith('Unread source paths:'));const trimmed=JSON.parse(mapLine.slice(mapLine.indexOf('{'))).sourceProjectMap;assert.ok(trimmed.listedFiles<16);assert.ok(trimmed.listedFiles>=1);assert.equal(trimmed.indexedFiles,16);assert.equal(trimmed.truncated,true);assert.equal(JSON.stringify(result),saved);

  for(const roots of[{source:'/source',wiki:'relative'},{source:'/source',wiki:'/wiki\nPRIVATE'},{source:'/source',wiki:'/a/../wiki'},{source:'/source',wiki:'/wiki',unknown:'/PRIVATE'},{source:'/else',wiki:'/wiki'}])assert.equal(knowledgeRootsLine({roots},'/source'),'');
 }finally{fs.readFileSync=read;}
});
