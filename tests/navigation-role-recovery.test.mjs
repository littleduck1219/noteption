import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {retrieveMemory} from '../lib/retrieval.mjs';
import {knowledgeNavigation} from '../lib/knowledge-navigation.mjs';
import {navigationSnapshotCandidates} from '../lib/navigation-snapshots.mjs';
import {navigationRoleHints,orderNavigationDocuments,matchesNavigationRole} from '../lib/navigation-roles.mjs';

const query='채택 결정의 이유와 최근 검증하지 않은 범위';
function fixture(t){
 const home=fs.mkdtempSync(path.join(os.tmpdir(),'noteption-nav-roles-'));t.after(()=>fs.rmSync(home,{recursive:true,force:true}));
 const root=path.join(home,'knowledge'),wiki=path.join(root,'Projects/Example'),source=path.join(home,'source'),config=path.join(home,'.noteption');
 for(const p of [wiki,source,config,path.join(root,'Cheatsheets')])fs.mkdirSync(p,{recursive:true});
 fs.writeFileSync(path.join(config,'config.json'),JSON.stringify({storage:{version:1,root,kind:'directory',projectsRoot:'Projects',cheatsheetsRoot:'Cheatsheets',atlas:{enabled:false}}}));
 fs.writeFileSync(path.join(config,'projects.json'),JSON.stringify([{id:'p1',name:'Example',projectPath:source,wikiRoot:wiki,storageRoot:root,central:true}]));
 const put=(name,text)=>fs.writeFileSync(path.join(wiki,name),text);
 return {home,root,wiki,source,put,args:{home,project:'p1'}};
}
function run(f,extra={}){return retrieveMemory({...f.args,query,mode:'knowledge',format:'numbered',budget:6000,...extra});}
function names(r){return (r.navigationSnapshots?.results??[]).map(e=>path.basename(e.path));}
function check(r,budget=6000){
 assert.equal(r.status,'MISS');assert.equal(r.answerVerified,false);assert.deepEqual(r.results,[]);assert.ok(Buffer.byteLength(JSON.stringify(r))<=budget);
 if(!r.navigationSnapshots)return;
 assert.equal(r.navigationSnapshots.ranked,false);assert.equal(r.navigationSnapshots.lexicalMatch,false);
 assert.ok(r.navigationSnapshots.results.length<=2);
 for(const e of r.navigationSnapshots.results){const raw=fs.readFileSync(e.path,'utf8');const text=e.numberedText.split('\n').map((s,i,a)=>i===a.length-1&&s===''?'':s.slice(`${e.start+i}: `.length)).join('\n');assert.equal(text,raw.slice(e.offsets.from,e.offsets.to));assert.equal(e.hash,createHash('sha256').update(fs.readFileSync(e.path)).digest('hex'));assert.equal(e.offsets.unit,'utf16');}
}
function noise(f,n=2){for(let i=0;i<n;i++)f.put(`noise-${i}.md`,'An unrelated delivery contact.\n');}

test('multi-role MISS returns neutral-name decision and verification originals',t=>{
 const f=fixture(t);f.put('memo-a.md','Applied: bounded work is the adopted operating policy.\n');f.put('memo-b.md','Validation: checked staging; production remains untested.\n');noise(f);
 const r=run(f);assert.deepEqual(new Set(names(r)),new Set(['memo-a.md','memo-b.md']));check(r);
});
test('role diversity is ordered before eight-path and 768-byte navigation caps',t=>{
 const f=fixture(t);for(let i=0;i<9;i++)f.put(`decision-${i}-${'a'.repeat(100)}.md`,'Approved policy.\n');
 const verify=`z-${'b'.repeat(100)}.md`;f.put(verify,'Validation: observed local behavior only.\n');
 const r=run(f);assert.ok(names(r).includes(verify));assert.equal(names(r).length,2);assert.ok(r.knowledgeNavigation.files.some(x=>x.relativePath===verify));assert.ok(r.knowledgeNavigation.files.length<=8);assert.ok(Buffer.byteLength(JSON.stringify(r.knowledgeNavigation))<=768);check(r);
});
test('explicit historical marker does not crowd out a neutral approved requirement',t=>{
 const f=fixture(t);f.put('a-old-decision.md','Replaced: the old rule allowed any device.\n');f.put('z-note.md','Approved requirement: access requires a managed device.\n');noise(f);
 const r=run(f,{query:'현재 채택 결정의 이유'});assert.equal(names(r)[0],'z-note.md');check(r);
});
test('historical-only request retains the superseded original before newer hints',t=>{
 const f=fixture(t);f.put('z-old-decision.md','Superseded: the old rule allowed any device.\n');f.put('a-note.md','Approved requirement: access requires a managed device.\n');noise(f);
 const r=run(f,{query:'이전 결정의 근거'});assert.equal(names(r)[0],'z-old-decision.md');check(r);
});
test('not replaced and not superseded are not historical markers',t=>{
 const f=fixture(t);f.put('a-decision.md','Superseded: retired rule.\n');f.put('b-decision.md','Not replaced; not superseded. The approved rule remains.\n');noise(f);
 const r=run(f,{query:'현재 결정의 근거'});assert.equal(names(r)[0],'b-decision.md');check(r);
});
test('visible headings and unverified-scope prose are usable navigation roles',t=>{
 const f=fixture(t);f.put('memo-a.md','# Approved requirement\nAn operating boundary.\n');f.put('memo-b.md','# Unverified scope\nProduction was not tested.\n');noise(f);
 const r=run(f);assert.deepEqual(new Set(names(r)),new Set(['memo-a.md','memo-b.md']));check(r);
});
test('metadata and fenced or inline examples do not generate role hints',t=>{
 const f=fixture(t);f.put('a.md','---\nnote: Approved decision and Validation\n---\nOrdinary prose.\n');f.put('b.md','````md\n# Approved decision\n```\nValidation: example only.\n````\nOrdinary prose.\n');f.put('c.md','`Approved decision` and `Validation` are example labels.\n');f.put('d.md','    Approved decision and Validation\n\nOrdinary prose.\n');
 const r=run(f);assert.deepEqual(names(r),[]);check(r);
});
test('BOM and CRLF fences preserve actual later role text and originals',t=>{
 const f=fixture(t);f.put('a.md','\ufeff---\r\nnote: old\r\n---\r\n````md\r\n# Irrelevant sample\r\n```\r\n````\r\n# Approved requirement\r\nOperating boundary.\r\n');f.put('b.md','~~~md\r\n# Irrelevant sample\r\n~~~\r\nValidation: only local checks.\r\n');noise(f);
 const r=run(f);assert.deepEqual(new Set(names(r)),new Set(['a.md','b.md']));check(r);
});
test('role hints after the first 2048 raw bytes do not influence navigation',t=>{
 const f=fixture(t);f.put('a.md','x'.repeat(2050)+'\n\nApproved decision.\n');f.put('b.md','x'.repeat(2050)+'\n\nValidation: distant evidence.\n');noise(f);
 const r=run(f);assert.deepEqual(names(r),[]);check(r);
});
test('cached role parsing invalidates when the same document text changes',()=>{
 const doc={kind:'wiki',root:'/tmp',relative:'memo.md',title:'memo',path:'/tmp/memo.md',text:'Ordinary prose.\n'},others=[1,2,3].map(i=>({kind:'wiki',relative:`noise-${i}.md`,title:'noise',path:`/tmp/noise-${i}.md`,text:'Unrelated prose.\n'}));
 const index={documents:[doc,...others],truncated:false};let navigation=knowledgeNavigation(index,{results:[]},6000,query,'/tmp');assert.equal(navigationSnapshotCandidates(index,navigation,query),null);
 doc.text='Applied: adopted operating policy.\n';navigation=knowledgeNavigation(index,{results:[]},6000,query,'/tmp');assert.deepEqual(navigationSnapshotCandidates(index,navigation,query)?.documents,[doc]);
 doc.text='Ordinary prose again.\n';navigation=knowledgeNavigation(index,{results:[]},6000,query,'/tmp');assert.equal(navigationSnapshotCandidates(index,navigation,query),null);
});
test('oversized priority originals and tiny shared budgets retain bounded map fallback',t=>{
 const f=fixture(t);f.put('a.md','Approved decision.\n'+'x'.repeat(2100));f.put('b.md','Validation: local evidence.\n');noise(f);
 const r=run(f);assert.deepEqual(names(r),[]);check(r);const tiny=run(f,{budget:1500});check(tiny,1500);
});
test('the separate small corpus path remains unchanged for non-role requests',t=>{
 const f=fixture(t);f.put('one.md','Ordinary text.\n');f.put('two.md','Other ordinary text.\n');const r=run(f,{query:'무관한질의'});assert.equal(r.navigationSnapshots.reason,'small-scoped-corpus');assert.equal(names(r).length,2);check(r);
});

function document(text,relative='memo.md'){return {kind:'wiki',relative,title:'memo',path:'/tmp/'+relative,text};}
test('the hint prefix cap is UTF8 bytes rather than Unicode characters',()=>{
 const doc=document('한'.repeat(700)+'\nApproved decision.\nValidation: far beyond the byte cap.\n');
 assert.ok(doc.text.indexOf('Approved')<2048);assert.ok(Buffer.byteLength(doc.text.slice(0,doc.text.indexOf('Approved')))>2048);assert.deepEqual(navigationRoleHints(doc).roles,[]);
});
test('role hint cache invalidates filename and kind fields on the same object',()=>{
 const doc=document('Ordinary text.\n');assert.deepEqual(navigationRoleHints(doc).roles,[]);doc.relative='decision.md';assert.deepEqual(navigationRoleHints(doc).roles,['decision']);doc.kind='code';assert.deepEqual(navigationRoleHints(doc).roles,[]);doc.kind='wiki';doc.relative='memo.md';assert.deepEqual(navigationRoleHints(doc).roles,[]);
});
test('multiline HTML comments and unclosed metadata do not supply visible roles',()=>{
 assert.deepEqual(navigationRoleHints(document('<!--\nApproved decision.\nValidation: hidden example.\n-->\nOrdinary text.\n')).roles,[]);
 assert.deepEqual(navigationRoleHints(document('Ordinary <!-- Approved decision and Validation --> prose.\n')).roles,[]);
 assert.deepEqual(navigationRoleHints(document('---\nnote: |\n  Approved decision\n  Validation: metadata only\n')).roles,[]);
});
test('a historical multi-role original cannot crowd out two current-request role originals',t=>{
 const f=fixture(t);f.put('a-history.md','Superseded decision and validation: retired policy and old measurement.\n');f.put('b-current.md','Approved decision: adopted operating policy.\n');f.put('c-observation.md','Validation: latest scoped observation.\n');noise(f,1);
 const r=run(f,{query:'현재 결정의 근거와 최신 검증 범위'});assert.deepEqual(new Set(names(r)),new Set(['b-current.md','c-observation.md']));check(r);
});
test('a temporally neutral role question retains stable document ordering',t=>{
 const f=fixture(t);f.put('a-old-decision.md','Superseded: retired operating policy.\n');f.put('z-note.md','Approved decision: adopted operating policy.\n');noise(f);
 const r=run(f,{query:'결정 근거'});assert.equal(names(r)[0],'a-old-decision.md');check(r);
});

test('a compound incident and verification request retains both navigation roles',t=>{
 const f=fixture(t);f.put('memo-a.md','Incident report: a scoped failure observation.\n');f.put('memo-b.md','Validation: the recovery was tested locally.\n');noise(f);
 const r=run(f,{query:'장애 원인의 근거와 최근 검증 범위'});assert.deepEqual(new Set(names(r)),new Set(['memo-a.md','memo-b.md']));check(r);
});

test('no-role navigation preserves secondary stable order without reading document text',()=>{
 let reads=0;const docs=['a','b','c'].map(name=>({relative:name+'.md',title:name,kind:'wiki',get text(){reads++;return 'Ordinary prose.\n';}}));
 assert.deepEqual(orderNavigationDocuments(docs,'무관한질의',doc=>doc===docs[1]?2:0),[docs[1],docs[0],docs[2]]);
 assert.equal(matchesNavigationRole(docs[0],'무관한질의'),false);assert.equal(reads,0);
});
test('a literal HTML comment opener inside a code span does not hide later visible headings',()=>{
 const doc=document('`<!--` is a literal comment opener.\n\n# Approved requirement\nOperating boundary.\n');assert.deepEqual(navigationRoleHints(doc).roles,['decision']);
});
test('a multiline code span cannot supply a navigation role from its interior',()=>{
 const doc=document('`Example text\nValidation: example only\n`\n\nOrdinary prose.\n');assert.deepEqual(navigationRoleHints(doc).roles,[]);
});
test('frontmatter delimiter whitespace is excluded consistently with document scanning',()=>{
 assert.deepEqual(navigationRoleHints(document('--- \nnote: Approved decision and Validation\n--- \nOrdinary prose.\n')).roles,[]);
 assert.deepEqual(navigationRoleHints(document('---\nnote: hidden\n--- \nApproved requirement: visible operating boundary.\n')).roles,['decision']);
});
test('literal comment and code-span openers in indented or quoted examples cannot hide later headings',()=>{
 for(const example of ['    <!--','    `','\t<!--','\t`','> <!--','> `']){
  const doc=document(example+'\n\n# Approved requirement\nOperating boundary.\n');assert.deepEqual(navigationRoleHints(doc).roles,['decision'],example);
 }
});
test('indented closing markers still close already active comments and code spans',()=>{
 for(const example of ['<!--\n    -->','`literal text\n    `']){
  const doc=document(example+'\n\n# Approved requirement\nOperating boundary.\n');assert.deepEqual(navigationRoleHints(doc).roles,['decision'],example);
 }
});
