import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { queryMemory, readMemory, exploreMemory, retrieveMemory } from '../lib/retrieval.mjs';
function fixture(t) {
 const home=fs.mkdtempSync(path.join(os.tmpdir(),'noteption-retrieval-'));t.after(()=>fs.rmSync(home,{recursive:true,force:true}));
 const root=path.join(home,'knowledge'),wiki=path.join(root,'Projects/Example'),source=path.join(home,'source'),configDir=path.join(home,'.noteption');
 for(const p of [wiki,source,configDir,path.join(root,'Cheatsheets')])fs.mkdirSync(p,{recursive:true});
 fs.writeFileSync(path.join(configDir,'projects.json'),JSON.stringify([{id:'p1',name:'Example',slug:'example',projectPath:source,wikiRoot:wiki,storageRoot:root,central:true}]));
 fs.writeFileSync(path.join(configDir,'config.json'),JSON.stringify({storage:{version:1,root,kind:'directory',projectsRoot:'Projects',cheatsheetsRoot:'Cheatsheets',atlas:{enabled:false}}}));
 return {home,root,wiki,source,configDir,args:{home,projectPath:source}};
}
test('ranked bounded evidence, exact reading, related links and stale reference rejection',t=>{
 const f=fixture(t);fs.writeFileSync(path.join(f.wiki,'Runbook.md'),'# Operations\n\n## 배포 절차\n\n배포 명령은 npm run release 입니다.\n\n[[Rollback]]\n\n## Payroll\n\n급여는 다른 문서에서 확인합니다.\n');
 fs.writeFileSync(path.join(f.wiki,'Rollback.md'),'# Rollback\n\n배포 실패 시 이전 버전을 복원합니다.\n');
 const result=queryMemory({...f.args,query:'배포 명령',budget:3500});assert.equal(result.status,'MATCH');assert.ok(Buffer.byteLength(JSON.stringify(result))<=3500);
 assert.ok(result.results[0].text.includes('npm run release'));assert.ok(!JSON.stringify(result).includes('급여'));
 const selected=readMemory({...f.args,ref:result.results[0].ref});assert.ok(selected.text.includes('npm run release'));assert.ok(selected.start<=5&&selected.end>=5);
 assert.ok(exploreMemory({...f.args,ref:result.results[0].ref}).links.some(v=>v.path.endsWith('Rollback.md')));
 fs.appendFileSync(path.join(f.wiki,'Runbook.md'),'\nchanged');assert.throws(()=>readMemory({...f.args,ref:result.results[0].ref}),/changed|변경/i);
});
test('MISS, conflict copies, symlinks, traversal and ambiguous registrations',t=>{
 const f=fixture(t);fs.writeFileSync(path.join(f.wiki,'Note.md'),'# Storage\n\nDatabase backup uses snapshots.');fs.writeFileSync(path.join(f.wiki,'Leak.sync-conflict.md'),'# dragonfruit\n\nwrong');
 fs.writeFileSync(path.join(f.home,'outside.md'),'# dragonfruit\n\nprivate');fs.symlinkSync(path.join(f.home,'outside.md'),path.join(f.wiki,'Leak.md'));
 assert.equal(queryMemory({...f.args,query:'dragonfruit'}).status,'MISS');assert.equal(queryMemory({...f.args,query:'프로젝트에 대해 알려줘'}).status,'MISS');
 const ref=Buffer.from(JSON.stringify({project:'p1',kind:'wiki',relative:'../../outside.md',start:1,end:2,hash:'x'})).toString('base64url');assert.throws(()=>readMemory({...f.args,ref}),/path|ref|경로|Invalid/i);
 const file=path.join(f.configDir,'projects.json'),rows=JSON.parse(fs.readFileSync(file));rows.push({...rows[0],id:'p2',projectPath:''});fs.writeFileSync(file,JSON.stringify(rows));
 assert.throws(()=>queryMemory({...f.args,project:'Example',query:'backup'}),/ambiguous|여러/i);assert.equal(queryMemory({...f.args,project:'p2',query:'backup'}).status,'MATCH');
});
test('default scope only includes linked shared references; explicit cheatsheet scope searches all',t=>{
 const f=fixture(t);fs.mkdirSync(path.join(f.root,'.noteption'));fs.writeFileSync(path.join(f.root,'.noteption/cheatsheet-links.json'),JSON.stringify({version:1,links:{'Cheatsheets/Formula.md':['p1']}}));
 fs.writeFileSync(path.join(f.root,'Cheatsheets/Formula.md'),'# Heat transfer\n\nQ = U × A × ΔT.');fs.writeFileSync(path.join(f.root,'Cheatsheets/Other.md'),'# Unrelated\n\nMars rover formula.');
 assert.equal(queryMemory({...f.args,query:'heat transfer'}).results[0].kind,'cheatsheet');assert.equal(queryMemory({...f.args,query:'Mars rover'}).status,'MISS');assert.equal(queryMemory({...f.args,scope:'cheatsheet',query:'Mars rover'}).status,'MATCH');
});
test('CLI is read-only and prompt hook is compact rather than mandatory five-note bootstrap',t=>{
 const f=fixture(t);fs.writeFileSync(path.join(f.wiki,'Note.md'),'# Backup\n\nUse snapshot backup.');
 const run=spawnSync(process.execPath,['bin/noteption.mjs','query','--query','snapshot','--project-path',f.source],{encoding:'utf8',env:{...process.env,HOME:f.home}});assert.equal(run.status,0,run.stderr);assert.equal(JSON.parse(run.stdout).status,'MATCH');assert.deepEqual(fs.readdirSync(f.source),[]);
 const hook=spawnSync(process.execPath,['hooks/noteption-prompt-submit.js'],{encoding:'utf8',env:{...process.env,PLUGIN_DATA:'test'}});assert.equal(hook.status,0,hook.stderr);const context=JSON.parse(hook.stdout).hookSpecificOutput.additionalContext;assert.ok(Buffer.byteLength(context)<1800);assert.match(context,/query/);assert.doesNotMatch(context,/then the registered Project Root, Active Context/);
});
test('title-only lexical matches, wiki-root links and complete response budgets',t=>{
 const f=fixture(t);fs.mkdirSync(path.join(f.wiki,'A'));fs.mkdirSync(path.join(f.wiki,'B'));
 fs.writeFileSync(path.join(f.wiki,'A/Source.md'),'# 배포\n\n복구 문서는 [[B/Rollback]]를 참고합니다.');fs.writeFileSync(path.join(f.wiki,'B/Rollback.md'),'이전 버전을 복원합니다.');
 const title=queryMemory({...f.args,query:'Rollback',budget:1500});assert.equal(title.status,'MATCH');assert.ok(Buffer.byteLength(JSON.stringify(title))<=1500);
 const source=queryMemory({...f.args,query:'배포 복구'}).results.find(r=>r.path.endsWith('Source.md'));assert.ok(exploreMemory({...f.args,ref:source.ref}).links.some(r=>r.path.endsWith('Rollback.md')));
 const file=path.join(f.configDir,'projects.json'),rows=JSON.parse(fs.readFileSync(file));rows[0].name='가'.repeat(128);fs.writeFileSync(file,JSON.stringify(rows));
 const miss=queryMemory({...f.args,query:'dragonfruit',budget:1500});assert.ok(Buffer.byteLength(JSON.stringify(miss))<=1500);
 rows[0].name='가'.repeat(3000);fs.writeFileSync(file,JSON.stringify(rows));assert.throws(()=>queryMemory({...f.args,query:'dragonfruit',budget:1500}),/identity/i);
});
test('CRLF frontmatter, long Korean lines and cross-storage associations stay scoped',t=>{
 const f=fixture(t);fs.writeFileSync(path.join(f.wiki,'Long.md'),'---\r\ntitle: MetadataSecret\r\n---\r\n# 열전달\r\n'+ '열전달 계산 공식과 조건을 검토합니다. '.repeat(200));
 const result=queryMemory({...f.args,query:'열전달',budget:3500});assert.equal(result.status,'MATCH');assert.ok(Buffer.byteLength(JSON.stringify(result))<=3500);assert.ok(result.results.every(r=>r.start>=4));assert.ok(readMemory({...f.args,ref:result.results[0].ref}).text.includes('열전달'));
 assert.equal(queryMemory({...f.args,query:'MetadataSecret'}).status,'MISS');
 const other=path.join(f.home,'other');fs.mkdirSync(other);fs.mkdirSync(path.join(other,'Cheatsheets'));fs.mkdirSync(path.join(other,'.noteption'));fs.writeFileSync(path.join(other,'Cheatsheets/Secret.md'),'# dragonfruit\n\nOther storage source.');fs.writeFileSync(path.join(other,'.noteption/cheatsheet-links.json'),JSON.stringify({version:1,links:{'Cheatsheets/Secret.md':['p1']}}));
 const cfg=JSON.parse(fs.readFileSync(path.join(f.configDir,'config.json')));cfg.storage.root=other;fs.writeFileSync(path.join(f.configDir,'config.json'),JSON.stringify(cfg));
 const scoped=queryMemory({...f.args,query:'dragonfruit'});assert.equal(scoped.status,'MISS');assert.ok(scoped.warnings.length);
});
test('explore enforces the serialized budget even when only warnings are returned',t=>{
 const f=fixture(t);let wiki=f.wiki;
 for(let i=0;i<4;i++){wiki=path.join(wiki,'x'.repeat(180));fs.mkdirSync(wiki);}
 fs.writeFileSync(path.join(wiki,'Note.md'),'# Budget\n\nBudget evidence.');
 for(let i=0;i<3;i++)fs.writeFileSync(path.join(wiki,`Bad${i}.md`),'x'.repeat(1_048_577));
 const file=path.join(f.configDir,'projects.json'),rows=JSON.parse(fs.readFileSync(file));rows[0].wikiRoot=wiki;fs.writeFileSync(file,JSON.stringify(rows));
 const result=queryMemory({...f.args,query:'Budget',budget:24000});assert.ok(result.results.length);
 const related=exploreMemory({...f.args,ref:result.results[0].ref,budget:1500});assert.ok(Buffer.byteLength(JSON.stringify(related))<=1500);assert.equal(related.truncated,true);
});

test('retrieve routes code, knowledge and mixed questions without a mandatory second read',t=>{
 const f=fixture(t);fs.mkdirSync(path.join(f.source,'src'));fs.writeFileSync(path.join(f.source,'src/save.ts'),'export function saveDocument(expectedToken) {\n  if (!expectedToken) throw new Error("missing token");\n  return expectedToken;\n}\n');
 fs.writeFileSync(path.join(f.wiki,'Decision.md'),'# 저장 결정\n\n저장 충돌을 방지하기로 결정한 이유는 외부 편집 보존입니다.');
 const code=retrieveMemory({...f.args,query:'saveDocument 함수 구현'});assert.equal(code.route.selected,'code');assert.ok(code.results.some(r=>r.kind==='code'&&r.text.includes('saveDocument')));assert.ok(code.results.every(r=>r.kind==='code'));assert.match(code.results[0].hash,/^[a-f0-9]{64}$/);assert.ok(code.checkedAt);assert.ok(!('ref' in code.results[0]));
 const knowledge=retrieveMemory({...f.args,query:'저장 충돌을 방지하기로 결정한 이유'});assert.equal(knowledge.route.selected,'knowledge');assert.ok(knowledge.results.some(r=>r.kind==='wiki'&&r.text.includes('외부 편집 보존')));
 const mixed=retrieveMemory({...f.args,query:'저장 결정 이유와 saveDocument 함수 구현',budget:6000});assert.equal(mixed.route.selected,'mixed');assert.ok(mixed.results.some(r=>r.kind==='code'));assert.ok(mixed.results.some(r=>r.kind==='wiki'));assert.ok(Buffer.byteLength(JSON.stringify(mixed))<=6000);
 const manual=retrieveMemory({...f.args,query:'saveDocument',mode:'knowledge'});assert.equal(manual.route.selected,'knowledge');
});
test('retrieve source traversal, symlink and ignored secret/build files remain excluded',t=>{
 const f=fixture(t);fs.writeFileSync(path.join(f.source,'main.ts'),'export const unobtainium = 42;');
 for(const dir of ['node_modules','target','.git','dist']){fs.mkdirSync(path.join(f.source,dir));fs.writeFileSync(path.join(f.source,dir,'leak.ts'),'unobtainium should not appear');}
 fs.writeFileSync(path.join(f.source,'.env'),'unobtainium=secret');fs.writeFileSync(path.join(f.source,'credentials.json'),'unobtainium secret');fs.writeFileSync(path.join(f.home,'outside.ts'),'unobtainium outside');fs.symlinkSync(path.join(f.home,'outside.ts'),path.join(f.source,'linked.ts'));
 const r=retrieveMemory({...f.args,query:'unobtainium',mode:'code',budget:1500});assert.equal(r.status,'MATCH');assert.equal(r.results.length,1);assert.equal(r.results[0].path,fs.realpathSync(path.join(f.source,'main.ts')));assert.ok(Buffer.byteLength(JSON.stringify(r))<=1500);
 assert.throws(()=>retrieveMemory({...f.args,query:'unobtainium',file:'../outside.ts'}),/path|outside|Invalid|escape/i);
 assert.throws(()=>retrieveMemory({...f.args,query:'unobtainium',file:'linked.ts'}),/symlink|allowed/i);
 assert.throws(()=>retrieveMemory({...f.args,query:'unobtainium',file:'credentials.json'}),/excluded|supported|allowed/i);
 const old=r.results[0].hash;fs.appendFileSync(path.join(f.source,'main.ts'),'\n// changed');assert.notEqual(retrieveMemory({...f.args,query:'unobtainium',mode:'code'}).results[0].hash,old);
 assert.throws(()=>retrieveMemory({...f.args,query:'unobtainium',mode:'invalid'}),/mode/i);
});
test('retrieve supports knowledge-only registrations, ambiguous questions and tight budgets',t=>{
 const f=fixture(t);fs.writeFileSync(path.join(f.wiki,'Note.md'),'# Backup\n\nSnapshot backup.');const p=path.join(f.configDir,'projects.json'),rows=JSON.parse(fs.readFileSync(p));rows[0].projectPath='';fs.writeFileSync(p,JSON.stringify(rows));
 const r=retrieveMemory({home:f.home,project:'p1',query:'backup',budget:1500});assert.ok(r.results.some(x=>x.kind==='wiki'));assert.ok(Buffer.byteLength(JSON.stringify(r))<=1500);
 const unavailable=retrieveMemory({home:f.home,project:'p1',query:'saveDocument 함수',mode:'code'});assert.equal(unavailable.status,'UNAVAILABLE');assert.deepEqual(unavailable.results,[]);
 assert.throws(()=>retrieveMemory({...f.args,project:'p1',query:'x',mode:'code',scope:'cheatsheet'}),/scope/i);
});
test('retrieve CLI returns citeable originals without creating pointers or caches',t=>{
 const f=fixture(t);fs.writeFileSync(path.join(f.source,'main.ts'),'export function sum(a,b) { return a+b; }');const before=fs.readdirSync(f.configDir);
 const run=spawnSync(process.execPath,['bin/noteption.mjs','retrieve','sum 함수 구현','--project-path',f.source],{encoding:'utf8',env:{...process.env,HOME:f.home}});assert.equal(run.status,0,run.stderr);const out=JSON.parse(run.stdout);assert.equal(out.route.selected,'code');assert.ok(out.results[0].text.includes('a+b'));assert.deepEqual(fs.readdirSync(f.configDir),before);assert.deepEqual(fs.readdirSync(f.source),['main.ts']);
});

test('retrieve reads YAML source headers and handles missing wiki independently from code',t=>{
 const f=fixture(t);fs.writeFileSync(path.join(f.source,'build.yml'),'---\nmode: snapshotbackup\n');fs.rmSync(f.wiki,{recursive:true});
 const r=retrieveMemory({...f.args,query:'snapshotbackup',mode:'code'});assert.equal(r.status,'MATCH');assert.ok(r.results[0].text.includes('mode: snapshotbackup'));
 const mixed=retrieveMemory({...f.args,query:'snapshotbackup',mode:'mixed'});assert.ok(mixed.results.some(e=>e.kind==='code'));assert.equal(mixed.truncated,true);assert.ok(mixed.warnings.some(w=>w.includes('Knowledge unavailable')));
});
test('retrieve withholds evidence changed between scan and source verification',t=>{
 const f=fixture(t),file=path.join(f.source,'save.ts');fs.writeFileSync(file,'export const snapshotmarker = 1;');let reads=0;const original=fs.readFileSync;
 fs.readFileSync=function(p,...args){if(fs.realpathSync(String(p))===fs.realpathSync(file)&&++reads===2)fs.appendFileSync(file,'\n// changed during lookup');return original.call(this,p,...args);};
 try{const r=retrieveMemory({...f.args,query:'snapshotmarker',mode:'code'});assert.equal(r.status,'STALE');assert.deepEqual(r.results,[]);assert.ok(r.warnings.some(w=>w.includes('changed')));}finally{fs.readFileSync=original;}
});

test('code retrieval ranks the requested identifier rather than routing intent words',t=>{
 const f=fixture(t);fs.writeFileSync(path.join(f.source,'storage.ts'),'export function enabled(config) { return config.indexEnabled !== false; }');fs.writeFileSync(path.join(f.source,'routing.ts'),'const examples = "함수 구현 코드 정의 심벌";');
 const out=retrieveMemory({...f.args,query:'indexEnabled 함수 구현',mode:'code'});assert.ok(out.results.length);assert.ok(out.results.every(x=>x.text.includes('indexEnabled')));
});

test('rationale phrasing keeps knowledge reachable even with function or symbol words',t=>{
 const f=fixture(t);fs.writeFileSync(path.join(f.source,'send.ts'),'export function retryDelay() { return 200; }');fs.writeFileSync(path.join(f.wiki,'Decision.md'),'# 지연 정책\n\nretryDelay 값은 외부 서비스 부하를 줄이기 위해 채택했습니다.');
 for(const query of ['왜 retryDelay를 이 값으로 정했지?','이 함수가 왜 이렇게 작성됐어?','이 코드를 채택한 근거를 알려줘','API가 왜 이 방식인지와 source 구현을 같이 설명해줘']){
  const r=retrieveMemory({...f.args,query});assert.notEqual(r.route.selected,'code',query);assert.ok(r.route.preferred==='knowledge'||r.route.selected==='knowledge');
 }
 const explicit=retrieveMemory({...f.args,query:'왜 retryDelay?',mode:'code'});assert.equal(explicit.route.selected,'code');
});
test('routed retrieval covers distinct facets instead of repeating the same heading match',t=>{
 const f=fixture(t);
 fs.writeFileSync(path.join(f.wiki,'Policy.md'),'# Policy\n\n## Alpha\n\nalphaqueue limit is 17.\n\n## Beta\n\nbetastore path is /data.\n\n## Gamma\n\ngammaretry is 5.\n\n## Delta\n\ndeltabackup runs nightly.');
 fs.writeFileSync(path.join(f.wiki,'Summary.md'),'# alphaqueue\n\nalphaqueue limit is 17. alphaqueue alphaqueue.');
 const r=retrieveMemory({...f.args,query:'alphaqueue betastore gammaretry deltabackup',mode:'knowledge'});const text=r.results.map(x=>x.text).join('\n');
 for(const term of ['alphaqueue','betastore','gammaretry','deltabackup'])assert.ok(text.includes(term),term);
 assert.ok(Buffer.byteLength(JSON.stringify(r))<=6000);
});
test('routed code search does not let matching filenames surface unrelated chunks',t=>{
 const f=fixture(t);fs.writeFileSync(path.join(f.source,'invoice.ts'),'export function issueInvoice() { return "paidmarker"; }\n'+('const unrelated = 10;\n').repeat(180));
 const r=retrieveMemory({...f.args,query:'invoice paidmarker function',mode:'code',limit:1});assert.ok(r.results[0].text.includes('paidmarker'));
});

test('tight budgets retain a fitting original excerpt when adjacent expansion cannot fit',t=>{
 const f=fixture(t);fs.writeFileSync(path.join(f.wiki,'Budget.md'),'# Note\n\n## Alpha\n\nalphaqueue '+('neutral '.repeat(70))+'\n\n## Beta\n\nbetastore '+('neutral '.repeat(70))+'\n');
 const r=retrieveMemory({...f.args,query:'alphaqueue betastore',mode:'knowledge',budget:1500});assert.equal(r.status,'MATCH');assert.ok(r.results.length);assert.ok(Buffer.byteLength(JSON.stringify(r))<=1500);
});

test('retrieve returns syntax declaration and owned call contexts as original evidence',t=>{
 const f=fixture(t);fs.writeFileSync(path.join(f.source,'functions.ts'),'export function target(v:number) { return v+1; }\nexport function caller() { const answer = target(2); return answer; }\n');
 const r=retrieveMemory({...f.args,query:'target 선언과 호출',mode:'code',symbol:'target',budget:6000});assert.ok(r.results.some(e=>e.context?.relation==='declaration'));assert.ok(r.results.some(e=>e.context?.relation==='call'&&e.text.includes('function caller')));assert.ok(r.results.every(e=>e.hash&&e.offsets));
});

test('multiple facets share one budget and retain unresolved facets without claiming answers',t=>{
 const f=fixture(t);fs.writeFileSync(path.join(f.wiki,'Policy.md'),'# Policy\n\n## Alpha\n\nalphaqueue is 17.\n\n## Beta\n\nbetastore is /data.');
 const r=retrieveMemory({...f.args,queries:['alphaqueue','betastore','missingmarker'],mode:'knowledge',budget:3500});assert.equal(r.facets.length,3);assert.ok(r.facets[0].returnedCandidates>0);assert.ok(r.facets[1].returnedCandidates>0);assert.equal(r.facets[2].returnedCandidates,0);assert.equal(r.answerVerified,false);assert.ok(Buffer.byteLength(JSON.stringify(r))<=3500);
 assert.throws(()=>retrieveMemory({...f.args,queries:[''],mode:'knowledge'}),/query|facet/i);
});
test('roles prefer explicit decision evidence and paths are reusable without reconstruction',t=>{
 const f=fixture(t);fs.writeFileSync(path.join(f.source,'a.ts'),'export function alphaqueue() { return 17; }');fs.writeFileSync(path.join(f.wiki,'Decision Log.md'),'# Decision\n\nalphaqueue 선택 이유는 안정성입니다.');fs.writeFileSync(path.join(f.wiki,'Summary.md'),'# Summary\n\nalphaqueue 선택 이유는 안정성입니다.');
 const r=retrieveMemory({...f.args,query:'alphaqueue 선택 이유',mode:'knowledge'});assert.equal(r.results[0].role,'decision');assert.equal(r.answerVerified,false);
 const code=retrieveMemory({...f.args,query:'alphaqueue',mode:'code'}).results.find(e=>e.kind==='code');assert.equal(code.relativePath,'a.ts');assert.equal(code.rootId,'source');assert.equal(retrieveMemory({...f.args,query:'alphaqueue',mode:'code',file:code.relativePath}).status,'MATCH');
});
test('historical cause requirements and adaptive selection remain explicit, not verified claims',t=>{
 const f=fixture(t);for(let i=0;i<4;i++)fs.writeFileSync(path.join(f.wiki,`Record${i}.md`),'# Validation\n\nalphaqueue 수정 결과를 검증했습니다. '+i);
 const r=retrieveMemory({...f.args,query:'alphaqueue 과거 발생 원인',mode:'knowledge',selection:'adaptive'});assert.ok(r.requirements.includes('historical-cause-needs-explicit-record'));assert.ok(r.results.length<=2);assert.equal(r.answerVerified,false);
 assert.throws(()=>retrieveMemory({...f.args,query:'alphaqueue',selection:'invalid'}),/selection/i);
});

test('numbered facets, symbol targets and CLI batch retrieval keep explicit scope and budgets',t=>{
 const f=fixture(t);fs.writeFileSync(path.join(f.source,'api.ts'),'export function target(v:number) { return v+1; }');fs.writeFileSync(path.join(f.wiki,'Note.md'),'# Validation\n\nalphaqueue 17.\n\n## Beta\n\nbetastore /data.');
 const numbered=retrieveMemory({...f.args,query:'정책 ① alphaqueue ② betastore',mode:'knowledge'});assert.equal(numbered.facets.length,2);
 const run=spawnSync(process.execPath,['bin/noteption.mjs','retrieve','--queries','["alphaqueue","betastore"]','--mode','knowledge','--project-path',f.source],{encoding:'utf8',env:{...process.env,HOME:f.home}});assert.equal(run.status,0,run.stderr);assert.equal(JSON.parse(run.stdout).facets.length,2);
 const sym=retrieveMemory({...f.args,query:'선언',symbol:'target'});assert.equal(sym.route.selected,'code');assert.ok(sym.results.some(x=>x.context?.symbol==='target'));
 assert.throws(()=>retrieveMemory({...f.args,queries:['alphaqueue'],query:'betastore'}),/both/);
});

test('current causal questions do not falsely require a historical incident record',t=>{
 const f=fixture(t);fs.writeFileSync(path.join(f.source,'divide.ts'),'export function divide(x:number) { return 1/x; }');const r=retrieveMemory({...f.args,query:'현재 divide 함수 오류 원인',mode:'code'});assert.ok(!r.requirements.includes('historical-cause-needs-explicit-record'));assert.ok(r.requirements.includes('causal-claim-needs-direct-evidence'));
});
test('module TypeScript extensions participate in syntax retrieval',t=>{
 const f=fixture(t);fs.writeFileSync(path.join(f.source,'module.mts'),'export function target() { return 42; }');const r=retrieveMemory({...f.args,query:'target 선언',symbol:'target',mode:'code'});assert.ok(r.results.some(e=>e.relativePath==='module.mts'&&e.context?.relation==='declaration'));
});
test('a valid long common prefix in a numbered query is not multiplied into an invalid request',t=>{
 const f=fixture(t);fs.writeFileSync(path.join(f.wiki,'Note.md'),'# Data\n\nalpha beta gamma delta epsilon zeta.');const query='x'.repeat(400)+' ① alpha ② beta ③ gamma ④ delta ⑤ epsilon ⑥ zeta';assert.ok(query.length<=512);const r=retrieveMemory({...f.args,query,mode:'knowledge'});assert.equal(r.facets.length,6);
});

test('independent facets in one source file are not limited to two excerpts',t=>{
 const f=fixture(t);
 const names=['alphaqueue','betastore','gammaretry','deltabackup'];
 fs.writeFileSync(path.join(f.source,'operations.ts'),names.map((name,i)=>`export function ${name}(){return ${i+17}}`).join('\n'));
 const r=retrieveMemory({...f.args,queries:names,mode:'code',limit:4,budget:6000});
 assert.equal(r.status,'MATCH');
 assert.ok(r.facets.every(facet=>facet.returnedCandidates>0),JSON.stringify(r.facets));
 assert.ok(Buffer.byteLength(JSON.stringify(r))<=6000);
 assert.equal(r.answerVerified,false);
});

test('a shared query word does not conceal distinct source facets',t=>{
 const f=fixture(t),names=['alphaqueue','betastore','gammaretry','deltabackup'];
 fs.writeFileSync(path.join(f.source,'policy.ts'),names.map((name,i)=>`export function ${name}(){return {policy: ${17+i}}}`).join('\n'));
 const r=retrieveMemory({...f.args,queries:names.map(name=>'policy '+name),mode:'code',limit:4,budget:6000});
 for(const name of names)assert.ok(r.results.some(v=>v.text.includes(name)),`Missing ${name}`);
 assert.ok(Buffer.byteLength(JSON.stringify(r))<=6000);
});

test('source words find camelCase and snake_case identifiers without exact spelling',t=>{
 const f=fixture(t);
 fs.writeFileSync(path.join(f.source,'limits.ts'),'export const maxRetryTimeoutMs = 1250;\n');
 fs.writeFileSync(path.join(f.source,'policy.rs'),'pub const RETRY_ATTEMPT_LIMIT: usize = 7;\n');
 const camel=retrieveMemory({...f.args,query:'retry timeout',mode:'code'});
 assert.ok(camel.results.some(v=>v.text.includes('maxRetryTimeoutMs')));
 const snake=retrieveMemory({...f.args,query:'attempt limit',mode:'code'});
 assert.ok(snake.results.some(v=>v.text.includes('RETRY_ATTEMPT_LIMIT')));
 const exact=retrieveMemory({...f.args,query:'maxRetryTimeoutMs',mode:'code'});
 assert.ok(exact.results.some(v=>v.text.includes('maxRetryTimeoutMs')));
});

test('batched ranking reuse does not retain old text between requests',t=>{
 const f=fixture(t),file=path.join(f.wiki,'Limits.md');
 fs.writeFileSync(file,'# Limits\n\nalphaqueue policy value 17. betastore policy value 23.\n');
 const input={...f.args,queries:['alphaqueue','betastore'],mode:'knowledge'};
 const first=retrieveMemory(input);assert.ok(first.results.some(r=>r.text.includes('17')));
 fs.writeFileSync(file,'# Limits\n\nalphaqueue policy value 31. betastore policy value 47.\n');
 const second=retrieveMemory(input);assert.ok(second.results.some(r=>r.text.includes('31')));
 assert.ok(second.results.every(r=>!r.text.includes('17')));
 assert.notEqual(second.results[0].hash,first.results[0].hash);
});

test('a missing optional relationship registry is empty rather than unavailable',t=>{
 const f=fixture(t);
 fs.writeFileSync(path.join(f.wiki,'Policy.md'),'# alphaqueue\n\nCurrent policy is bounded.');
 fs.writeFileSync(path.join(f.root,'Cheatsheets/Unlinked.md'),'# alphaqueue\n\nUnlinked shared note.');
 const r=retrieveMemory({...f.args,query:'alphaqueue',mode:'knowledge'});
 assert.equal(r.status,'MATCH');assert.ok(r.results.every(v=>v.kind==='wiki'));
 assert.ok(!r.warnings.some(w=>w.includes('Shared references unavailable')),JSON.stringify(r.warnings));
 assert.equal(fs.existsSync(path.join(f.root,'.noteption')),false);
});
test('an optional relationship registry still rejects symlinked metadata',t=>{
 const f=fixture(t),outside=path.join(f.home,'outside-relations');fs.mkdirSync(outside);
 fs.writeFileSync(path.join(f.wiki,'Policy.md'),'# alphaqueue\n\nCurrent project policy.');
 fs.writeFileSync(path.join(f.root,'Cheatsheets/Unlinked.md'),'# alphaqueue\n\nMust remain unlinked.');
 fs.writeFileSync(path.join(outside,'cheatsheet-links.json'),JSON.stringify({version:1,links:{'Cheatsheets/Unlinked.md':['p1']}}));
 fs.symlinkSync(outside,path.join(f.root,'.noteption'));
 const r=retrieveMemory({...f.args,query:'alphaqueue',mode:'knowledge'});
 assert.ok(r.warnings.some(w=>/symlink/i.test(w)),JSON.stringify(r.warnings));
 assert.ok(r.results.every(v=>v.kind==='wiki'));
});

test('source retrieval includes public Markdown contracts as references',t=>{
 const f=fixture(t),folder=path.join(f.source,'skills/relations');fs.mkdirSync(folder,{recursive:true});
 const text='# alphalink contract\n\nExternalrelation keys are relative to the storage boundary.\n';
 fs.writeFileSync(path.join(folder,'SKILL.md'),text);
 fs.mkdirSync(path.join(f.source,'.private'));fs.writeFileSync(path.join(f.source,'.private/secret.md'),'alphalink externalrelation hiddenpayload');
 const r=retrieveMemory({...f.args,query:'alphalink externalrelation',mode:'code'});
 const found=r.results.find(v=>v.relativePath==='skills/relations/SKILL.md');assert.ok(found);
 assert.equal(found.role,'reference');assert.equal(found.context,undefined);
 assert.equal(found.text,text.slice(found.offsets.from,found.offsets.to));
 assert.ok(!JSON.stringify(r).includes('hiddenpayload'));
});

test('a short knowledge record retains status and all sections as one original',t=>{
 const f=fixture(t);
 const body='---\nstatus: open\n---\n# Migration\n\n'+['alphaqueue','betastore','gammaretry','deltabackup'].map((name,i)=>`## ${name}\n\n${name} value ${17+i}. `+'neutral '.repeat(70)+'\n').join('\n');
 fs.writeFileSync(path.join(f.wiki,'Migration.md'),body);
 const r=retrieveMemory({...f.args,query:'alphaqueue betastore gammaretry deltabackup',mode:'knowledge',budget:4500});
 for(const name of ['alphaqueue','betastore','gammaretry','deltabackup'])assert.ok(r.results.some(v=>v.text.includes(name)),`Missing ${name}`);
 assert.ok(r.results.some(v=>v.text.includes('status: open')));
 assert.equal(r.results.length,1);const v=r.results[0];assert.equal(v.extent,'document');assert.equal(v.text,body);assert.equal(v.offsets.from,0);assert.equal(v.offsets.to,body.length);assert.ok(Buffer.byteLength(JSON.stringify(r))<=4500);
 assert.equal(r.answerVerified,false);
});

test('schema questions prioritize source contracts while rationale retains knowledge',t=>{
 const f=fixture(t);
 fs.writeFileSync(path.join(f.source,'contract.md'),'# 치트시트 관계 JSON\n\n키와 버전 검증은 sourcecontract 규칙을 따른다.');
 fs.writeFileSync(path.join(f.wiki,'Decision.md'),'# 치트시트 관계 JSON 결정\n\n키와 버전은 historychoice 이유로 채택했다.');
 const schema=retrieveMemory({...f.args,query:'치트시트 관계 JSON 키 버전 검증'});
 assert.equal(schema.route.selected,'mixed');assert.equal(schema.route.preferred,'code');assert.equal(schema.results[0].kind,'code');
 const english=retrieveMemory({...f.args,query:'cheatsheet JSON keys versions'});assert.equal(english.route.preferred,'code');
 const why=retrieveMemory({...f.args,query:'왜 치트시트 관계 JSON 키 버전을 채택했나'});
 assert.equal(why.route.preferred,'knowledge');assert.equal(why.results[0].kind,'wiki');
});

test('natural-language code search returns complete small function boundaries under the shared budget',t=>{
 const f=fixture(t);
 const text='// '+('padding '.repeat(110))+'\nfunction saveSettings() {\n  // 저장 설정 처리\n  const enabled = true;\n  return enabled;\n}\n';
 fs.writeFileSync(path.join(f.source,'settings.mjs'),text);
 const result=retrieveMemory({...f.args,query:'저장 설정 처리',mode:'code',budget:6000});
 const hit=result.results.find(r=>r.text.includes('저장 설정 처리'));
 assert.ok(hit);assert.ok(hit.text.includes('function saveSettings()'));
 assert.ok(hit.text.includes('return enabled;\n}'));
 assert.equal(text.slice(hit.offsets.from,hit.offsets.to),hit.text);
 assert.ok(Buffer.byteLength(JSON.stringify(result))<=6000);
 assert.equal(result.answerVerified,false);
});

test('Rust symbol retrieval exposes definitions and callers as original bounded evidence',t=>{
 const f=fixture(t),text='// 🦆\nfn target(value: &str) -> String { value.to_owned() }\nfn caller() { target("한글"); }\n';
 fs.writeFileSync(path.join(f.source,'main.rs'),text);
 const result=retrieveMemory({...f.args,query:'target 선언 호출',symbol:'target',budget:6000});
 assert.ok(result.results.some(r=>r.context?.relation==='declaration'&&r.text.includes('value.to_owned()')));
 assert.ok(result.results.some(r=>r.context?.relation==='call'&&r.context.owner==='caller'));
 assert.ok(result.results.every(r=>text.slice(r.offsets.from,r.offsets.to)===r.text));
 assert.ok(Buffer.byteLength(JSON.stringify(result))<=6000);assert.equal(result.answerVerified,false);
});
test('knowledge retrieval offers actual shallow source directories without hidden, dependency or symlink paths',t=>{
 const f=fixture(t);
 fs.writeFileSync(path.join(f.wiki,'Layout.md'),'# UI layout\n\n미리보기 확인창 수정 기록입니다.');
 for(const dir of ['desktop/src','desktop/src-tauri','lib','.hidden','node_modules/module','target/output','secrets'])fs.mkdirSync(path.join(f.source,dir),{recursive:true});
 const outside=path.join(f.home,'outside');fs.mkdirSync(outside);fs.mkdirSync(path.join(outside,'private'));fs.symlinkSync(outside,path.join(f.source,'linked'));
 const result=retrieveMemory({...f.args,query:'미리보기 확인창 기록',mode:'knowledge'});
 assert.ok(result.sourceNavigation);
 assert.equal(result.sourceNavigation.root,fs.realpathSync(f.source));
 assert.ok(result.sourceNavigation.directories.includes('desktop/src'));
 assert.ok(result.sourceNavigation.directories.includes('desktop/src-tauri'));
 assert.ok(result.sourceNavigation.directories.includes('lib'));
 assert.ok(result.sourceNavigation.directories.every(dir=>!/(?:hidden|node_modules|target|secrets|linked|private)/.test(dir)));
 assert.equal(result.sourceNavigation.depth,2);
 assert.ok(Buffer.byteLength(JSON.stringify(result.sourceNavigation))<=384);
 assert.equal(fs.existsSync(path.join(f.source,'.noteption')),false);
});
test('source navigation uses only spare response bytes and never evicts original evidence',t=>{
 const f=fixture(t);fs.mkdirSync(path.join(f.source,'desktop/src'),{recursive:true});
 fs.writeFileSync(path.join(f.wiki,'Layout.md'),'# Layout\n\nconfiguration '+('configuration detail '.repeat(80)));
 const wide=retrieveMemory({...f.args,query:'configuration',mode:'knowledge',budget:24000});
 assert.ok(wide.sourceNavigation);
 const withoutNavigation={...wide};delete withoutNavigation.sourceNavigation;
 const budget=Math.max(1500,Buffer.byteLength(JSON.stringify(withoutNavigation))+96);
 const tight=retrieveMemory({...f.args,query:'configuration',mode:'knowledge',budget});
 assert.deepEqual(tight.results,wide.results);
 assert.equal(tight.sourceNavigation,undefined);
 assert.ok(Buffer.byteLength(JSON.stringify(tight))<=budget);
});
test('knowledge-only or unavailable source projects do not acquire navigation or new warnings',t=>{
 const f=fixture(t);fs.writeFileSync(path.join(f.wiki,'Note.md'),'# memory\n\nRemember the migration.');
 const p=path.join(f.configDir,'projects.json'),rows=JSON.parse(fs.readFileSync(p));rows[0].projectPath=path.join(f.home,'unavailable');fs.writeFileSync(p,JSON.stringify(rows));
 const result=retrieveMemory({home:f.home,project:'p1',mode:'knowledge',query:'migration'});
 assert.equal(result.status,'MATCH');assert.equal(result.sourceNavigation,undefined);assert.deepEqual(result.warnings,[]);
});
test('directory navigation is capped at two levels and explicit shared scope omits project paths',t=>{
 const f=fixture(t);fs.writeFileSync(path.join(f.wiki,'Note.md'),'# navigation\n\nDirectory navigation record.');
 for(let i=0;i<16;i++)fs.mkdirSync(path.join(f.source,'folder'+String(i).padStart(2,'0'),'nested/deep'),{recursive:true});
 const result=retrieveMemory({...f.args,query:'navigation',mode:'knowledge'});
 assert.ok(result.sourceNavigation.directories.length<=12);assert.equal(result.sourceNavigation.truncated,true);
 assert.ok(result.sourceNavigation.directories.every(dir=>dir.split('/').length<=2));
 fs.writeFileSync(path.join(f.root,'Cheatsheets/Formula.md'),'# navigation\n\nDirectory navigation formula.');
 const shared=retrieveMemory({...f.args,query:'navigation',scope:'cheatsheet'});
 assert.equal(shared.status,'MATCH');assert.equal(shared.sourceNavigation,undefined);
});
test('English adoption reasons retain decision evidence alongside implementation',t=>{
 const f=fixture(t);fs.writeFileSync(path.join(f.source,'policy.ts'),'export const retryPolicy = { mode: "bounded", limit: 3 };');
 fs.writeFileSync(path.join(f.wiki,'Decision Current.md'),'# Current decision\n\nretryPolicy uses bounded limit 3, adopted to prevent duplicate writes during downstream overload. This replaces the previous unlimited policy.');
 for(const query of ['retryPolicy current policy limit adoption reason previous unlimited active implementation','retryPolicy implementation and reasons for adopting bounded retries']){
  const result=retrieveMemory({...f.args,query});
  assert.equal(result.route.selected,'mixed');assert.equal(result.route.preferred,'knowledge');
  assert.ok(result.results.some(r=>r.kind==='wiki'&&r.text.includes('duplicate writes')));
  assert.ok(result.results.some(r=>r.kind==='code'&&r.text.includes('limit: 3')));
  assert.equal(result.answerVerified,false);
 }
});
test('rationale routing respects explicit source overrides and does not match identifier substrings',t=>{
 const f=fixture(t);fs.writeFileSync(path.join(f.source,'cost.ts'),'export const reasonableCost = 3;');
 assert.equal(retrieveMemory({...f.args,query:'reasonableCost implementation'}).route.selected,'code');
 assert.equal(retrieveMemory({...f.args,query:'adoption reason implementation',mode:'code'}).route.selected,'code');
});
test('a knowledge MISS offers bounded unranked file paths rather than pretending to find evidence',t=>{
 const f=fixture(t);fs.writeFileSync(path.join(f.wiki,'Incident.md'),'# Observation\n\nThe request timed out after 3000 ms.');fs.writeFileSync(path.join(f.wiki,'Analysis.md'),'# Analysis\n\nWorker contention remains a hypothesis.');
 const result=retrieveMemory({...f.args,query:'장애 관찰 원인 가설',mode:'knowledge'});
 assert.equal(result.status,'MISS');assert.deepEqual(result.results,[]);assert.equal(result.answerVerified,false);
 assert.equal(result.knowledgeNavigation.ranked,false);
 assert.ok(result.knowledgeNavigation.files.some(f=>f.rootId==='wiki'&&f.relativePath==='Incident.md'));
 assert.ok(!JSON.stringify(result.knowledgeNavigation).includes('3000'));
 const match=retrieveMemory({...f.args,query:'timed out',mode:'knowledge'});
 assert.equal(match.status,'MATCH');assert.equal(match.knowledgeNavigation,undefined);
});
test('MISS navigation preserves selected project, active notes and shared-reference scope',t=>{
 const f=fixture(t);fs.writeFileSync(path.join(f.wiki,'Current.md'),'# Current\n\nA live record.');fs.writeFileSync(path.join(f.wiki,'Previous.md'),'---\nstatus: SUPERSEDED\n---\n# Previous\n\nAn old record.');fs.writeFileSync(path.join(f.wiki,'.hidden.md'),'hidden');
 fs.writeFileSync(path.join(f.home,'Outside.md'),'outside');fs.symlinkSync(path.join(f.home,'Outside.md'),path.join(f.wiki,'Linked.md'));
 fs.mkdirSync(path.join(f.root,'.noteption'));fs.writeFileSync(path.join(f.root,'.noteption/cheatsheet-links.json'),JSON.stringify({version:1,links:{'Cheatsheets/Shared.md':['p1']}}));
 fs.writeFileSync(path.join(f.root,'Cheatsheets/Shared.md'),'# Shared\n\nA linked reference.');fs.writeFileSync(path.join(f.root,'Cheatsheets/Unlinked.md'),'# Secret\n\nAnother project.');
 const result=retrieveMemory({...f.args,query:'한글미일치질문',mode:'knowledge'});
 assert.deepEqual(result.knowledgeNavigation.files.map(f=>f.relativePath).sort(),['Current.md','Shared.md']);
 assert.ok(result.knowledgeNavigation.files.some(f=>f.rootId==='cheatsheet'));
});
test('MISS file navigation shares the response budget and limits metadata and candidate count',t=>{
 const f=fixture(t);for(let i=0;i<20;i++)fs.writeFileSync(path.join(f.wiki,'Reference-'+String(i).padStart(2,'0')+'.md'),'# English\n\nA record.');
 for(const budget of [1500,2000,6000]){
  const result=retrieveMemory({...f.args,query:'한글미일치질문',mode:'knowledge',budget});
  assert.equal(result.status,'MISS');assert.ok(result.knowledgeNavigation);
  assert.ok(result.knowledgeNavigation.files.length<=8);assert.equal(result.knowledgeNavigation.truncated,true);
  assert.ok(Buffer.byteLength(JSON.stringify(result.knowledgeNavigation))<=768);
  assert.ok(Buffer.byteLength(JSON.stringify(result))<=budget);
 }
});
test('source-only MISS does not open a knowledge catalog',t=>{
 const f=fixture(t);fs.writeFileSync(path.join(f.wiki,'Incident.md'),'# Incident\n\nA record.');
 const result=retrieveMemory({...f.args,query:'unknownmarker',mode:'code'});
 assert.equal(result.status,'MISS');assert.equal(result.knowledgeNavigation,undefined);assert.equal(result.roots.wiki,undefined);
});
test('CLI repeated query flags preserve all facets without a JSON shell argument',t=>{
 const f=fixture(t);fs.writeFileSync(path.join(f.wiki,'Data.md'),'# Facts\n\nalphaqueue 17.\n\n## Beta\n\nbetastore /data.');
 for(const queryArgs of [['--query','alphaqueue','--query','betastore'],['alphaqueue','--query','betastore']]){
  const run=spawnSync(process.execPath,['bin/noteption.mjs','retrieve',...queryArgs,'--mode','knowledge','--home',f.home,'--project','p1'],{encoding:'utf8'});
  assert.equal(run.status,0,run.stderr);const result=JSON.parse(run.stdout);
  assert.equal(result.facets?.length,2);assert.ok(result.facets.every(f=>f.returnedCandidates>0));
  assert.equal(result.answerVerified,false);
 }
});
test('CLI repeated queries reject mixed JSON input and too many facets rather than discarding queries',t=>{
 const f=fixture(t);
 for(const queryArgs of [['--query','alpha','--query','beta','--queries','["gamma"]'],Array.from({length:7},(_,i)=>['--query','facet'+i]).flat()]){
  const run=spawnSync(process.execPath,['bin/noteption.mjs','retrieve',...queryArgs,'--home',f.home,'--project','p1'],{encoding:'utf8'});
  assert.notEqual(run.status,0);assert.match(run.stderr,/both|1\.\.6|six|6/i);
 }
});
test('activation gives recognized current projects a compact source layout before any retrieval',t=>{
 const f=fixture(t);fs.writeFileSync(path.join(f.source,'package.json'),'{}');fs.mkdirSync(path.join(f.source,'desktop/src'),{recursive:true});fs.mkdirSync(path.join(f.source,'lib'));
 const run=spawnSync(process.execPath,[path.resolve('hooks/noteption-prompt-submit.js')],{cwd:f.source,encoding:'utf8',env:{...process.env,PLUGIN_DATA:'test'}});
 assert.equal(run.status,0,run.stderr);const context=JSON.parse(run.stdout).hookSpecificOutput.additionalContext;
 assert.ok(context.includes(fs.realpathSync(f.source)));assert.match(context,/desktop\/src/);assert.match(context,/partial/);
 assert.match(context,/repeat --query/);assert.match(context,/knowledgeNavigation/);
 assert.ok(Buffer.byteLength(context)<1800);assert.equal(fs.existsSync(path.join(f.source,'.noteption')),false);
});
test('activation does not inventory arbitrary directories or follow symlink project markers',t=>{
 const f=fixture(t);fs.mkdirSync(path.join(f.source,'personal'));fs.writeFileSync(path.join(f.configDir,'projects.json'),'[]');const hook=path.resolve('hooks/noteption-prompt-submit.js');
 for(const symlinkMarker of [false,true]){
  if(symlinkMarker){fs.writeFileSync(path.join(f.home,'manifest.json'),'{}');fs.symlinkSync(path.join(f.home,'manifest.json'),path.join(f.source,'package.json'));}
  const run=spawnSync(process.execPath,[hook,'--home',f.home],{cwd:f.source,encoding:'utf8',env:{...process.env,PLUGIN_DATA:'test'}});
  assert.equal(run.status,0,run.stderr);const context=JSON.parse(run.stdout).hookSpecificOutput.additionalContext;
  assert.doesNotMatch(context,/Source dirs \(/);assert.ok(!context.includes(fs.realpathSync(f.source)));
 }
});
test('activation bounds the complete context for long multibyte installation paths',t=>{
 const f=fixture(t);fs.writeFileSync(path.join(f.source,'package.json'),'{}');fs.mkdirSync(path.join(f.source,'desktop/src'),{recursive:true});
 for(const [depth,width] of [[6,24],[8,32]]){
  const plugin=path.join(f.home,...Array.from({length:depth},()=> '長'.repeat(width)),'plugin');
  fs.mkdirSync(path.join(plugin,'hooks'),{recursive:true});fs.mkdirSync(path.join(plugin,'lib'));
  fs.writeFileSync(path.join(plugin,'package.json'),'{"type":"module"}');
  for(const name of ['hooks/noteption-activate.js','lib/source-retrieval.mjs','lib/retrieval-policy.mjs','lib/root-instructions.mjs','lib/hook-navigation.mjs'])fs.copyFileSync(path.resolve(name),path.join(plugin,name));
  const run=spawnSync(process.execPath,[path.join(plugin,'hooks/noteption-activate.js')],{cwd:f.source,encoding:'utf8',env:{...process.env,PLUGIN_DATA:'test'}});
  assert.equal(run.status,0,run.stderr);const context=JSON.parse(run.stdout).hookSpecificOutput.additionalContext;
  assert.ok(Buffer.byteLength(context)<1800);assert.match(context,/repeat --query/);assert.match(context,/knowledgeNavigation/);
  assert.match(context,/data/);assert.match(context,/past cause/);
  assert.ok(context.includes(plugin+'/bin/noteption.mjs')||context.includes('resolve plugin root; absolute path omitted'));
 }
});
test('source navigation limits directory enumeration work before sorting large directories',t=>{
 const f=fixture(t);fs.writeFileSync(path.join(f.wiki,'Note.md'),'# Memory\n\nKnown fact.');
 for(let i=0;i<310;i++)fs.writeFileSync(path.join(f.source,'file'+i+'.txt'),'');
 fs.mkdirSync(path.join(f.source,'src'));
 let enumerated=0;const readdir=fs.readdirSync,opendir=fs.opendirSync;
 const within=p=>String(p)===fs.realpathSync(f.source)||String(p).startsWith(fs.realpathSync(f.source)+path.sep);
 t.mock.method(fs,'readdirSync',function(p,...rest){const entries=readdir.call(fs,p,...rest);if(within(p))enumerated+=entries.length;return entries;});
 t.mock.method(fs,'opendirSync',function(p,...rest){const dir=opendir.call(fs,p,...rest);if(within(p)){const read=dir.readSync.bind(dir);t.mock.method(dir,'readSync',()=>{const entry=read();if(entry)enumerated++;return entry;});}return dir;});
 const result=retrieveMemory({...f.args,query:'Known fact',mode:'knowledge'});
 assert.equal(result.status,'MATCH');assert.ok(enumerated>0);assert.ok(enumerated<=256,'directory entries enumerated: '+enumerated);
});
test('MISS navigation follows scoped index links before a dense unrelated filename prefix',t=>{
 const f=fixture(t);for(let i=0;i<40;i++)fs.writeFileSync(path.join(f.wiki,'00 Reference '+i+'.md'),'# Reference\n\nA neutral record.');
 fs.writeFileSync(path.join(f.wiki,'Decision.md'),'# Decision\n\nAn active English policy.');fs.writeFileSync(path.join(f.wiki,'Contract.md'),'# Contract\n\nA supporting agreement.');
 fs.writeFileSync(path.join(f.wiki,'index.md'),'# Index\n\n[Current decision](Decision.md)\n\n[[Contract|Agreement]]');
 const result=retrieveMemory({...f.args,query:'현재 정책 채택 이유',mode:'knowledge'});
 assert.equal(result.status,'MISS');assert.deepEqual(result.results,[]);assert.equal(result.answerVerified,false);
 const names=result.knowledgeNavigation.files.map(x=>x.relativePath);
 assert.ok(names.includes('Decision.md'));assert.ok(names.includes('Contract.md'));
 assert.equal(result.knowledgeNavigation.ranked,false);
 assert.ok(Buffer.byteLength(JSON.stringify(result.knowledgeNavigation))<=768);
});
test('MISS role hints consider scoped documents beyond the first32 filenames',t=>{
 const f=fixture(t);for(let i=0;i<40;i++)fs.writeFileSync(path.join(f.wiki,'00 Reference '+i+'.md'),'# Reference\n\nA neutral record.');
 fs.writeFileSync(path.join(f.wiki,'Z Decision.md'),'# Decision\n\nThe active rationale.');
 const result=retrieveMemory({...f.args,query:'채택 이유',mode:'knowledge'});
 assert.equal(result.status,'MISS');assert.equal(result.knowledgeNavigation.files[0].relativePath,'Z Decision.md');
});
test('MISS hub navigation ignores outside, inactive, symlink and ambiguous link targets',t=>{
 const f=fixture(t);for(let i=0;i<20;i++)fs.writeFileSync(path.join(f.wiki,'00 Reference '+i+'.md'),'# Reference\n\nA neutral record.');
 fs.mkdirSync(path.join(f.wiki,'A'));fs.mkdirSync(path.join(f.wiki,'B'));
 for(const dir of ['A','B'])fs.writeFileSync(path.join(f.wiki,dir,'Shared.md'),'# Shared\n\nA scoped record.');
 fs.writeFileSync(path.join(f.wiki,'Z Current.md'),'# Current\n\nA scoped target.');fs.writeFileSync(path.join(f.wiki,'Retired.md'),'---\nstatus: RETIRED\n---\n# Retired\n\nOld.');
 const outside=path.join(f.home,'Outside.md');fs.writeFileSync(outside,'outside');fs.symlinkSync(outside,path.join(f.wiki,'Alias.md'));
 fs.writeFileSync(path.join(f.root,'Cheatsheets/Unlinked.md'),'# Unlinked\n\nAnother project.');
 fs.writeFileSync(path.join(f.wiki,'index.md'),'# Index\n\n[[Shared]]\n[[Z Current]]\n[[Alias]]\n[[Retired]]\n[Outside](../../../../Outside.md)\n[[../../Cheatsheets/Unlinked]]\n[External](https://example.com/a.md)');
 const result=retrieveMemory({...f.args,query:'한글미일치질문',mode:'knowledge'}),names=result.knowledgeNavigation.files.map(x=>x.relativePath);
 assert.equal(names[0],'Z Current.md');assert.ok(!names.some(n=>/Shared|Alias|Retired|Outside|Unlinked/.test(n)));
});
test('MISS hub hints do not turn fenced or inline code examples into navigation links',t=>{
 const f=fixture(t);for(let i=0;i<20;i++)fs.writeFileSync(path.join(f.wiki,'00 Reference '+i+'.md'),'# Reference\n\nA neutral record.');
 for(const name of ['Z Actual','Z Example','Z Inline'])fs.writeFileSync(path.join(f.wiki,name+'.md'),'# Record\n\nA scoped record.');
 fs.writeFileSync(path.join(f.wiki,'index.md'),'# Index\n\n[[Z Actual]]\n\n```md\n[[Z Example]]\n```\n\n`[[Z Inline]]`\n');
 const result=retrieveMemory({...f.args,query:'한글미일치질문',mode:'knowledge'}),names=result.knowledgeNavigation.files.map(x=>x.relativePath);
 assert.equal(names[0],'Z Actual.md');assert.ok(!names.includes('Z Example.md'));assert.ok(!names.includes('Z Inline.md'));
});

test('MISS hub fences close only when the closing run has no info text',t=>{
 const f=fixture(t);for(let i=0;i<20;i++)fs.writeFileSync(path.join(f.wiki,'00 Reference '+i+'.md'),'# Reference\n\nA neutral record.');
 for(const name of ['Z Actual','Z Example'])fs.writeFileSync(path.join(f.wiki,name+'.md'),'# Record\n\nA scoped record.');
 fs.writeFileSync(path.join(f.wiki,'index.md'),'# Index\n\n```md\n```not-a-closing-fence\n[[Z Example]]\n```\n\n[[Z Actual]]');
 const result=retrieveMemory({...f.args,query:'한글미일치질문',mode:'knowledge'}),names=result.knowledgeNavigation.files.map(x=>x.relativePath);
 assert.equal(names[0],'Z Actual.md');assert.ok(!names.includes('Z Example.md'));
});

test('causal questions with source symbols keep recorded knowledge in scope',t=>{
 const f=fixture(t);
 fs.writeFileSync(path.join(f.source,'dialog.ts'),'export function pendingAction() { return false; }');
 fs.writeFileSync(path.join(f.wiki,'Issue.md'),'# Issue\n\npendingAction 확인창 잔류 원인: 과거 원인은 확인되지 않았다.');
 for(const query of ['pendingAction 확인창 잔류 원인','pendingAction dialog cause','pendingAction failure causes','what caused pendingAction failure','pendingAction causal mechanism']){
  const result=retrieveMemory({...f.args,query});assert.equal(result.route.selected,'mixed');assert.ok(result.results.some(e=>e.kind==='wiki'));assert.ok(result.results.some(e=>e.kind==='code'));assert.equal(result.answerVerified,false);
 }
 const explicit=retrieveMemory({...f.args,query:'pendingAction 원인',mode:'code'});assert.equal(explicit.route.selected,'code');
});
test('active writing rules named by a JSON file do not imply a source-only question',t=>{
 const f=fixture(t);fs.writeFileSync(path.join(f.source,'index.json'),'{"version":1}');
 fs.writeFileSync(path.join(f.wiki,'Rules.md'),'# Rules\n\nactive writing rules index.json 공통 작성 규칙.');
 for(const query of ['활성 공통 작성 규칙 index.json','active writing rules index.json']){
  const result=retrieveMemory({...f.args,query});assert.equal(result.route.selected,'knowledge');assert.ok(result.results.some(e=>e.kind==='wiki'));
 }
 for(const query of ['firewall rules','project firewall rules','common runtime rules'])assert.equal(retrieveMemory({...f.args,query}).route.selected,'mixed');
 const schema=retrieveMemory({...f.args,query:'rules index.json schema keys version validation'});assert.equal(schema.route.preferred,'code');assert.ok(schema.results.some(e=>e.kind==='code'));
});

test('retrieval adds static UI label hints from returned source without changing originals',t=>{
 const f=fixture(t),text='export function Panel(){return <aside><button>{busy ? "Working" : "Run"}</button><button>뒤로 돌아가기</button></aside>}';
 fs.writeFileSync(path.join(f.source,'Panel.tsx'),text);
 fs.writeFileSync(path.join(f.wiki,'UI.md'),'# UI\n\nPanel <button>Fictional</button>');
 const result=retrieveMemory({...f.args,query:'Panel 함수 구현',budget:6000});
 const entry=result.results.find(e=>e.relativePath==='Panel.tsx');assert.deepEqual(entry.staticControlLabels,['뒤로 돌아가기']);assert.ok(entry.text.includes('뒤로 돌아가기'));assert.equal(entry.text,text);assert.equal(result.answerVerified,false);
 const small=retrieveMemory({...f.args,query:'Panel 함수 구현',budget:1500});assert.ok(Buffer.byteLength(JSON.stringify(small))<=1500);assert.equal(small.results[0].text,text);assert.equal(small.results[0].hash,entry.hash);
 const knowledge=retrieveMemory({...f.args,query:'Panel',mode:'knowledge'});assert.ok(knowledge.results.every(e=>!('staticControlLabels' in e)));
});

test('mixed evidence reserves a fitting source excerpt before expanding a knowledge document',t=>{
 const f=fixture(t),source='export function computeValue(){return "alpha '+ 'b'.repeat(900)+'";}';
 fs.writeFileSync(path.join(f.source,'main.ts'),source);
 fs.writeFileSync(path.join(f.wiki,'Decision.md'),'# Decision\n\n## Rationale\n\nalpha policy reason recorded.\n\n## Other topic\n\n'+'unrelated '.repeat(190));
 const result=retrieveMemory({...f.args,query:'alpha reason computeValue function',budget:3500});
 assert.equal(result.route.selected,'mixed');assert.ok(result.results.some(e=>e.kind==='wiki'));assert.ok(result.results.some(e=>e.kind==='code'&&e.text===source));assert.ok(Buffer.byteLength(JSON.stringify(result))<=3500);assert.equal(result.answerVerified,false);
 const knowledge=retrieveMemory({...f.args,query:'alpha reason',mode:'knowledge',budget:3500});assert.equal(knowledge.results[0].extent,'document');assert.ok(knowledge.results[0].text.includes('unrelated'));
});
test('an oversized optional adjacent expansion does not hide the fitting original excerpt',t=>{
 const f=fixture(t);fs.writeFileSync(path.join(f.source,'main.ts'),'export function work(){return "alpha";}');
 fs.writeFileSync(path.join(f.wiki,'Decision.md'),'# Decision\n\n## Rationale\n\nalpha rationale.\n\n## Boundaries\n\nreason '+'extra '.repeat(200)+'tail.\n\n## Oversized\n\n'+'unrelated '.repeat(600));
 const result=retrieveMemory({...f.args,queries:['work function','alpha reason rationale'],budget:2300});
 assert.ok(result.results.some(e=>e.kind==='code'));assert.ok(result.results.some(e=>e.kind==='wiki'&&e.text.includes('alpha rationale')));assert.ok(Buffer.byteLength(JSON.stringify(result))<=2300);
});

test('duplicated source and wiki copies do not reserve a second kind of identical evidence',t=>{
 const f=fixture(t),text='# Decision\n\n## Rationale\n\nalpha policy reason recorded.\n\n## Other topic\n\n'+'unrelated '.repeat(190);
 fs.writeFileSync(path.join(f.source,'Decision.md'),text);fs.writeFileSync(path.join(f.wiki,'Decision.md'),text);
 const result=retrieveMemory({...f.args,query:'alpha reason function',budget:3500});
 const entry=result.results.find(e=>e.kind==='wiki');assert.equal(entry.extent,'document');assert.equal(entry.text,text);assert.ok(Buffer.byteLength(JSON.stringify(result))<=3500);
});

test('MISS exposes bounded unranked originals for a small scoped corpus without claiming matches',t=>{
 const f=fixture(t),notes={'Issue.md':'# Incident\n\n'+'Observed a queue spike. '.repeat(20),'Analysis.md':'# Analysis\n\n'+'Root cause remains unknown. '.repeat(15),'Decision.md':'# Decision\n\n'+'The mitigation is provisional. '.repeat(15)};
 for(const [name,text] of Object.entries(notes))fs.writeFileSync(path.join(f.wiki,name),text);
 const before=fs.readdirSync(f.configDir).sort();
 const result=retrieveMemory({...f.args,query:'관찰된 장애 원인 가설',mode:'knowledge',budget:6000});
 assert.equal(result.status,'MISS');assert.deepEqual(result.results,[]);assert.equal(result.answerVerified,false);assert.equal(result.navigationSnapshots.ranked,false);
 assert.deepEqual(result.navigationSnapshots.results.map(e=>e.relativePath).sort(),Object.keys(notes).sort());
 for(const entry of result.navigationSnapshots.results){assert.equal(entry.text,notes[entry.relativePath]);assert.equal(entry.start,1);assert.equal(entry.offsets.to,entry.text.length);assert.equal(entry.path,fs.realpathSync(path.join(f.wiki,entry.relativePath)));assert.match(entry.hash,/^[a-f0-9]{64}$/);}
 assert.ok(Buffer.byteLength(JSON.stringify(result))<=6000);assert.deepEqual(fs.readdirSync(f.configDir).sort(),before);
 const tight=retrieveMemory({...f.args,query:'관찰된 장애 원인 가설',mode:'knowledge',budget:1500});assert.equal(tight.navigationSnapshots,undefined);assert.ok(tight.knowledgeNavigation);assert.ok(Buffer.byteLength(JSON.stringify(tight))<=1500);
 const code=retrieveMemory({...f.args,query:'unmatchedSymbol',mode:'code'});assert.equal(code.navigationSnapshots,undefined);
});
test('navigation originals retain active project and linked-reference scope',t=>{
 const f=fixture(t);fs.writeFileSync(path.join(f.wiki,'Current.md'),'# Current\n\nAn active record.');fs.writeFileSync(path.join(f.wiki,'Retired.md'),'---\nstatus: RETIRED\n---\n# Previous\n\nInactive.');
 const other=path.join(f.root,'Projects/Other');fs.mkdirSync(other);fs.writeFileSync(path.join(other,'Foreign.md'),'foreign scope');const outside=path.join(f.home,'Outside.md');fs.writeFileSync(outside,'outside');fs.symlinkSync(outside,path.join(f.wiki,'Alias.md'));
 fs.writeFileSync(path.join(f.root,'Cheatsheets/Unlinked.md'),'unlinked other project');fs.writeFileSync(path.join(f.root,'Cheatsheets/Shared.md'),'# Shared\n\nAn active linked reference.');fs.mkdirSync(path.join(f.root,'.noteption'));fs.writeFileSync(path.join(f.root,'.noteption/cheatsheet-links.json'),JSON.stringify({version:1,links:{'Cheatsheets/Shared.md':['p1']}}));
 const result=retrieveMemory({...f.args,query:'한글미일치질문',mode:'knowledge'});
 assert.deepEqual(result.navigationSnapshots.results.map(e=>e.relativePath).sort(),['Current.md','Shared.md']);assert.ok(!JSON.stringify(result.navigationSnapshots).includes('Foreign'));assert.ok(!JSON.stringify(result.navigationSnapshots).includes('outside'));assert.equal(result.status,'MISS');
});
test('large MISS navigation provides role hints as originals without alphabetic filler',t=>{
 const f=fixture(t);for(let i=0;i<35;i++)fs.writeFileSync(path.join(f.wiki,'00 Noise '+i+'.md'),'# Reference\n\nAn unrelated note.');fs.writeFileSync(path.join(f.wiki,'Z Decision.md'),'# Decision\n\nThe recorded English rationale.');
 const result=retrieveMemory({...f.args,query:'채택한 이유',mode:'knowledge'});assert.equal(result.status,'MISS');assert.deepEqual(result.navigationSnapshots.results.map(e=>e.relativePath),['Z Decision.md']);assert.equal(result.navigationSnapshots.ranked,false);
});
test('an oversized priority original leaves the ordinary MISS map intact',t=>{
 const f=fixture(t);fs.writeFileSync(path.join(f.wiki,'Issue.md'),'# Incident\n\n'+'large English record '.repeat(120));fs.writeFileSync(path.join(f.wiki,'Previous.md'),'# Previous\n\nA smaller historical note.');
 const result=retrieveMemory({...f.args,query:'장애 원인',mode:'knowledge'});assert.equal(result.status,'MISS');assert.equal(result.navigationSnapshots,undefined);assert.ok(result.knowledgeNavigation.files.some(e=>e.relativePath==='Issue.md'));
});
test('changed navigation originals are rejected and registration is rechecked after their reads',t=>{
 const f=fixture(t),file=path.join(fs.realpathSync(f.wiki),'Issue.md');fs.writeFileSync(file,'# Incident\n\nEnglish observations.');
 const read=fs.readFileSync;let reads=0;
 try{
  fs.readFileSync=function(target,...args){const data=read.call(this,target,...args);if(String(target)===file&&++reads===2)return Buffer.from('Changed observations');return data;};
  const stale=retrieveMemory({...f.args,query:'장애 원인',mode:'knowledge'});assert.equal(stale.status,'STALE');assert.equal(stale.navigationSnapshots,undefined);assert.ok(stale.warnings.length);
 }finally{fs.readFileSync=read;}
 reads=0;
 try{
  fs.readFileSync=function(target,...args){const data=read.call(this,target,...args);if(String(target)===file&&++reads===2){const registry=path.join(f.configDir,'projects.json'),rows=JSON.parse(read(registry,'utf8'));rows[0].projectPath=path.join(f.home,'changed-source');fs.writeFileSync(registry,JSON.stringify(rows));}return data;};
  assert.throws(()=>retrieveMemory({...f.args,project:'p1',query:'장애 원인',mode:'knowledge'}),/registration changed/i);
 }finally{fs.readFileSync=read;}
});

test('activation reports root instruction presence without preloading bodies and explains MISS originals',t=>{
 const f=fixture(t);fs.writeFileSync(path.join(f.source,'AGENTS.md'),'PRIVATE_BODY_DO_NOT_PRELOAD');const outside=path.join(f.home,'private-rules.md');fs.writeFileSync(outside,'PRIVATE_LINK_BODY');fs.symlinkSync(outside,path.join(f.source,'CLAUDE.md'));
 function activation(){const run=spawnSync(process.execPath,[path.resolve('hooks/noteption-prompt-submit.js')],{cwd:f.source,encoding:'utf8',env:{...process.env,PLUGIN_DATA:'test'}});assert.equal(run.status,0,run.stderr);return JSON.parse(run.stdout).hookSpecificOutput.additionalContext;}
 const context=activation();assert.match(context,/Root instruction snapshot/);assert.match(context,/found: AGENTS\.md/);assert.match(context,/unknown: CLAUDE\.md/);assert.ok(!context.includes('PRIVATE_BODY'));assert.ok(!context.includes('PRIVATE_LINK_BODY'));assert.match(context,/navigationSnapshots/);assert.match(context,/unranked/);assert.ok(Buffer.byteLength(context)<1800);
 fs.unlinkSync(path.join(f.source,'AGENTS.md'));const absent=activation();assert.match(absent,/found: none/);assert.match(absent,/absent: AGENTS\.md/);assert.match(absent,/nested rules may exist/);
});

test('a large first code candidate cannot starve a later fitting code original',t=>{
 const f=fixture(t),big=path.join(f.source,'big.ts');fs.writeFileSync(path.join(f.source,'small.ts'),'export function fallback(){return "alpha";}');fs.writeFileSync(path.join(f.wiki,'Decision.md'),'# Decision\n\n## Rationale\n\nalpha policy reason recorded.\n\n## Other topic\n\n'+'unrelated '.repeat(150));
 for(const budget of [2400,2600,2800,3000,3200]){
  if(fs.existsSync(big))fs.unlinkSync(big);
  const reference=retrieveMemory({...f.args,query:'alpha reason computeValue function',budget});assert.ok(reference.results.some(e=>e.kind==='code'));assert.ok(reference.results.some(e=>e.kind==='wiki'));
  fs.writeFileSync(big,'export function computeValue(){return "alpha '+ 'b'.repeat(1200)+'";}');
  const result=retrieveMemory({...f.args,query:'alpha reason computeValue function',budget});assert.ok(result.results.some(e=>e.kind==='code'),'lost fitting code at budget '+budget);assert.ok(result.results.some(e=>e.kind==='wiki'));assert.ok(Buffer.byteLength(JSON.stringify(result))<=budget);
 }
});

test('budget-rejected code candidates are not reread as if selected evidence',t=>{
 const f=fixture(t),big=path.join(fs.realpathSync(f.source),'big.ts');fs.writeFileSync(big,'export function computeValue(){return "alpha '+ 'b'.repeat(1200)+'";}');fs.writeFileSync(path.join(f.source,'small.ts'),'export function fallback(){return "alpha";}');fs.writeFileSync(path.join(f.wiki,'Decision.md'),'# Decision\n\n## Rationale\n\nalpha policy reason recorded.\n\n## Other topic\n\n'+'unrelated '.repeat(150));
 const read=fs.readFileSync;let reads=0;
 try{
  fs.readFileSync=function(target,...args){if(String(target)===big)reads++;return read.call(this,target,...args);};
  const result=retrieveMemory({...f.args,query:'alpha reason computeValue function',budget:2600});assert.ok(result.results.some(e=>e.relativePath==='small.ts'));assert.ok(!result.results.some(e=>e.relativePath==='big.ts'));assert.equal(reads,1,'only the initial scoped scan should read a rejected original');
 }finally{fs.readFileSync=read;}
});


test('routed retrieval and CLI preserve long single questions without relaxing legacy or explicit facet bounds',t=>{
 const f=fixture(t),file=path.join(f.wiki,'Late.md');fs.writeFileSync(file,'# Evidence\n\nlateproof is the final requested evidence.');
 const question='unrelated '.repeat(300).slice(0,2038)+' lateproof';assert.equal(question.length,2048);
 const result=retrieveMemory({...f.args,query:question,mode:'knowledge',format:'numbered'});
 assert.equal(result.status,'MATCH');assert.ok(result.results.some(e=>e.path===fs.realpathSync(file)&&e.numberedText.includes('lateproof')));
 const cli=spawnSync(process.execPath,['bin/noteption.mjs','retrieve','--home',f.home,'--project-path',f.source,'--query',question,'--mode','knowledge','--format','numbered'],{encoding:'utf8'});
 assert.equal(cli.status,0,cli.stderr);assert.equal(JSON.parse(cli.stdout).status,'MATCH');
 assert.throws(()=>retrieveMemory({...f.args,query:question+'x'}),/2048/);
 assert.throws(()=>queryMemory({...f.args,query:question}),/512/);
 assert.throws(()=>retrieveMemory({...f.args,queries:['x'.repeat(257)]}),/256/);
 assert.throws(()=>retrieveMemory({...f.args,query:question,symbol:'extra_symbol'}),/2048/);
 const facets=retrieveMemory({...f.args,queries:['x'.repeat(256),'lateproof'],mode:'knowledge'});assert.equal(facets.status,'MATCH');
});


test('small mixed source corpus supplies navigation without unsolicited originals',t=>{
 const f=fixture(t),a=path.join(f.source,'a.py'),b=path.join(f.source,'port.txt');
 fs.writeFileSync(a,'def amount(n):\n    return n / 1000 * 17\n');fs.writeFileSync(b,'Input n is microlitres; result is millilitres.\n');fs.writeFileSync(path.join(f.wiki,'Check.md'),'# 점검\n냉각수 점검은 계산 한 건이며 실제 혼합은 미확인이다.');
 const args={...f.args,query:'냉각수 점검 한계',mode:'mixed',format:'numbered',budget:6000},r=retrieveMemory(args);
 assert.equal(r.status,'MATCH');assert.equal(r.answerVerified,false);assert.equal(r.sourceNavigationSnapshots,undefined);assert.ok(r.sourceNavigation);
 assert.ok(!r.results.some(e=>e.kind==='code'));assert.ok(Buffer.byteLength(JSON.stringify(r))<=6000);
 assert.equal(retrieveMemory({...args,mode:'knowledge'}).sourceNavigationSnapshots,undefined);
 const tight=retrieveMemory({...args,budget:1500});assert.ok(Buffer.byteLength(JSON.stringify(tight))<=1500);assert.equal(tight.sourceNavigationSnapshots,undefined);
 fs.writeFileSync(path.join(f.source,'c.py'),'x=1');fs.writeFileSync(path.join(f.source,'d.py'),'x=2');assert.equal(retrieveMemory(args).sourceNavigationSnapshots,undefined);
 fs.unlinkSync(path.join(f.source,'c.py'));fs.unlinkSync(path.join(f.source,'d.py'));fs.writeFileSync(a,'x'.repeat(2049));assert.equal(retrieveMemory(args).sourceNavigationSnapshots,undefined);
});

test('source recovery does not emit private or symlink originals and never expands an already returned partial path',t=>{
 const f=fixture(t);fs.writeFileSync(path.join(f.source,'a.py'),'def amount(n):\n    return n / 1000 * 17\n');fs.writeFileSync(path.join(f.source,'port.md'),'Input n is microlitres.');fs.writeFileSync(path.join(f.wiki,'Check.md'),'# 점검\n냉각수 점검의 한계.');
 const outside=path.join(f.home,'outside.txt');fs.writeFileSync(outside,'FOREIGN_BODY');fs.symlinkSync(outside,path.join(f.source,'linked.txt'));fs.writeFileSync(path.join(f.source,'credentials.txt'),'PRIVATE_BODY');
 const result=retrieveMemory({...f.args,query:'냉각수 점검 한계',mode:'mixed',format:'numbered',budget:6000});
 assert.equal(result.sourceNavigationSnapshots,undefined);assert.doesNotMatch(JSON.stringify(result),/FOREIGN_BODY|PRIVATE_BODY|linked\.txt|credentials/);
 const matched=retrieveMemory({...f.args,query:'amount',mode:'mixed',format:'numbered',budget:6000});assert.ok(matched.results.some(e=>e.path.endsWith('a.py')));
 assert.ok(!matched.sourceNavigationSnapshots?.results.some(e=>e.path.endsWith('a.py')));
});


test('zero knowledge metadata requires a complete warning-free eligible scan, not a lexical MISS',t=>{
 const f=fixture(t);fs.writeFileSync(path.join(f.source,'a.py'),'def needle(n): return n < 7');
 const args={...f.args,query:'needle',mode:'mixed',budget:6000};
 const empty=retrieveMemory(args);assert.equal(empty.knowledgeScope?.state,'empty-indexed-scope');assert.equal(empty.knowledgeScope.complete,true);assert.equal(empty.knowledgeScope.indexedDocuments,0);assert.equal(empty.roots.wiki,fs.realpathSync(f.wiki));
 assert.equal(retrieveMemory({...args,mode:'code'}).knowledgeScope,undefined);
 const other=path.join(f.wiki,'Other.md');fs.writeFileSync(other,'# Unrelated\nno shared terms.');assert.equal(retrieveMemory(args).knowledgeScope,undefined);
 fs.writeFileSync(other,'---\nstatus: archived\n---\n# Old\nnot eligible');assert.equal(retrieveMemory(args).knowledgeScope.indexedDocuments,0);
 fs.writeFileSync(other,Buffer.from([0xff]));assert.equal(retrieveMemory(args).knowledgeScope,undefined);fs.unlinkSync(other);
 const nested=path.join(f.wiki,...Array(34).fill('nested'));fs.mkdirSync(nested,{recursive:true});assert.equal(retrieveMemory(args).knowledgeScope,undefined);fs.rmSync(path.join(f.wiki,'nested'),{recursive:true});
 fs.mkdirSync(path.join(f.root,'.noteption'),{recursive:true});fs.writeFileSync(path.join(f.root,'Cheatsheets/Linked.md'),'# Other\nshared reference.');fs.writeFileSync(path.join(f.root,'.noteption/cheatsheet-links.json'),JSON.stringify({version:1,links:{'Cheatsheets/Linked.md':['p1']}}));assert.equal(retrieveMemory(args).knowledgeScope,undefined);
 const tight=retrieveMemory({...args,budget:1500});assert.ok(Buffer.byteLength(JSON.stringify(tight))<=1500);
});
