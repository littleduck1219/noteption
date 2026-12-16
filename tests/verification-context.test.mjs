import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { retrieveMemory,queryMemory,readMemory } from '../lib/retrieval.mjs';

function fixture(t, stablePath=false) {
  const temporary=fs.mkdtempSync(path.join(os.tmpdir(),'noteption-verification-'));
  t.after(()=>fs.rmSync(temporary,{recursive:true,force:true}));
  const canonical=fs.realpathSync(temporary);
  const home=stablePath?path.join(canonical,'p'.repeat(Math.max(1,100-canonical.length))):temporary;
  const root=path.join(home,'knowledge'),wiki=path.join(root,'Projects/Example'),source=path.join(home,'source'),config=path.join(home,'.noteption');
  for(const p of [wiki,source,config,path.join(root,'Cheatsheets')])fs.mkdirSync(p,{recursive:true});
  fs.writeFileSync(path.join(config,'config.json'),JSON.stringify({storage:{version:1,root,kind:'directory',projectsRoot:'Projects',cheatsheetsRoot:'Cheatsheets',atlas:{enabled:false}}}));
  fs.writeFileSync(path.join(config,'projects.json'),JSON.stringify([{id:'p1',name:'Example',projectPath:source,wikiRoot:wiki,storageRoot:root,central:true}]));
  return {home,wiki,source,args:{home,project:'p1'}};
}
const intro='# Report\n## Background\n'+('historical background unrelated. '.repeat(180))+'\n';
const decoded=e=>e.text??e.numberedText.split('\n').map((line,i)=>i===e.numberedText.split('\n').length-1&&line===''?'':line.slice(`${e.start+i}: `.length)).join('\n');
function verify(e){const raw=fs.readFileSync(e.path,'utf8');assert.equal(decoded(e),raw.slice(e.offsets.from,e.offsets.to));assert.equal(e.hash,createHash('sha256').update(fs.readFileSync(e.path)).digest('hex'));assert.equal(e.start,raw.slice(0,e.offsets.from).split('\n').length);assert.equal(e.end,raw.slice(0,e.offsets.to-1).split('\n').length);}
function retrieve(f,extra={}){return retrieveMemory({...f.args,query:'violetmark',mode:'knowledge',format:'numbered',budget:6000,...extra});}
function all(result){return result.results.map(decoded).join('\n');}

for(const headings of [['Verification results','Limitations'],['실제 검증 결과','검사와 한계'],['1. Measurements','2. Caveats']]){
 test(`verification retains adjacent unmatched caveats: ${headings.join('/')}`,t=>{
  const f=fixture(t),raw=intro+`## ${headings[0]}\nvioletmark passed observable checks.\n\n## ${headings[1]}\nThe untouched scope was not exercised.\n`;
  assert.ok(Buffer.byteLength(raw)>4096);fs.writeFileSync(path.join(f.wiki,'Report.md'),raw);
  const r=retrieve(f);assert.equal(r.status,'MATCH');assert.match(all(r),/untouched scope/);assert.ok(!all(r).includes('historical background'));
  assert.equal(r.answerVerified,false);assert.ok(!r.requirements.includes('verification-context-incomplete'));r.results.forEach(verify);
 });
}

test('whole verification section is retained beyond the original 1000-byte chunk',t=>{
 const f=fixture(t);fs.writeFileSync(path.join(f.wiki,'Report.md'),intro+'## Results\nvioletmark passed.\n'+('measured samples without query vocabulary.\n'.repeat(33))+'Result tail retained.\n## Limitations\nUnmeasured endpoint.\n');
 const r=retrieve(f,{budget:9000});assert.match(all(r),/Result tail retained/);assert.match(all(r),/Unmeasured endpoint/);r.results.forEach(verify);
});

test('same-parent caveats before and after results are included without hopping topics',t=>{
 const f=fixture(t);fs.writeFileSync(path.join(f.wiki,'Report.md'),intro+'## Scope\nOnly local scope.\n## Results\nvioletmark passed.\n## Caveats\nOne unexamined boundary.\n## Architecture\nAnother topic.\n## Limitations\nDistant unrelated limit.\n');
 const r=retrieve(f);assert.match(all(r),/Only local scope/);assert.match(all(r),/unexamined boundary/);assert.doesNotMatch(all(r),/Distant unrelated/);assert.doesNotMatch(all(r),/Another topic/);
});

test('empty parents and nested verification retain only their actual sibling scope',t=>{
 const f=fixture(t);fs.writeFileSync(path.join(f.wiki,'Report.md'),intro+'## Group A\n### Results\n#### Observation\nvioletmark passed.\n### Limitations\nWithin group A only.\n## Group B\n### Limitations\nForeign group scope.\n');
 const r=retrieve(f);assert.match(all(r),/Within group A/);assert.doesNotMatch(all(r),/Foreign group/);assert.ok(!r.requirements.includes('verification-context-incomplete'));r.results.forEach(verify);
});

test('nested caveats are already part of their verification parent subtree',t=>{
 const f=fixture(t);fs.writeFileSync(path.join(f.wiki,'Report.md'),intro+'## Verification\n### Results\nvioletmark passed.\n### Limitations\nNested scope was not checked.\n## Unrelated\nNothing else.\n');
 const r=retrieve(f);assert.match(all(r),/Nested scope/);assert.doesNotMatch(all(r),/Nothing else/);r.results.forEach(verify);
});

test('fence fake headings do not split scopes and a shorter fence cannot close the block',t=>{
 const f=fixture(t);fs.writeFileSync(path.join(f.wiki,'Report.md'),intro+'## Results\nvioletmark passed.\n````md\n## Other fake topic\n```\n## Another fake topic\n````\n## Limitations\nReal adjacent unverified scope.\n');
 const r=retrieve(f);assert.match(all(r),/Real adjacent unverified scope/);assert.match(all(r),/Other fake topic/);r.results.forEach(verify);
 const ref=queryMemory({...f.args,query:'violetmark',budget:6000}).results[0];assert.match(readMemory({...f.args,ref:ref.ref,budget:6000}).text,/Other fake topic/);
});

test('frontmatter fake headings and non-Markdown code comments create no verification relation',t=>{
 const f=fixture(t);fs.writeFileSync(path.join(f.wiki,'Report.md'),'---\nnote: |\n  ## Results\n  violetmark metadata\n---\n'+intro+'## Topic\nvioletmark ordinary body.\n## Limitations\nUnrelated caveat.\n');
 const r=retrieve(f);assert.doesNotMatch(all(r),/Unrelated caveat/);assert.ok(!r.requirements.includes('verification-context-incomplete'));
 fs.writeFileSync(path.join(f.source,'source.py'),'# Results\nvioletmark = 1\n# Limitations\n'+'other = 2\n'.repeat(200));
 const code=retrieve(f,{mode:'code',file:'source.py'});assert.ok(!code.requirements.includes('verification-context-incomplete'));code.results.forEach(verify);
});

test('mixed retrieval preserves a source original beside closed verification scope',t=>{
 const f=fixture(t);fs.writeFileSync(path.join(f.wiki,'Report.md'),intro+'## Results\nvioletmark passed observable checks.\n## Limitations\nUnverified external behavior.\n');fs.writeFileSync(path.join(f.source,'policy.ts'),'export function violetmark() { return 7; }\n');
 const r=retrieve(f,{mode:'mixed',query:'violetmark results function',budget:6000});assert.ok(r.results.some(e=>e.kind==='code'));assert.ok(r.results.some(e=>e.kind==='wiki'&&decoded(e).includes('Unverified external behavior')));assert.ok(Buffer.byteLength(JSON.stringify(r))<=6000);r.results.forEach(verify);
});

test('tight shared budgets retain positive evidence and an honest incomplete-context signal',t=>{
 const f=fixture(t);fs.writeFileSync(path.join(f.wiki,'Report.md'),intro+'## Results\nvioletmark passed.\n## Limitations\n'+('unmeasured boundary. '.repeat(120))+'\n');
 for(const budget of [1800,2100,2500]){
  const r=retrieve(f,{budget});assert.equal(r.status,'MATCH');assert.match(all(r),/violetmark passed/);assert.deepEqual(r.requirements,['verification-context-incomplete']);assert.equal(r.truncated,true);assert.equal(r.answerVerified,false);assert.ok(Buffer.byteLength(JSON.stringify(r))<=budget);r.results.forEach(verify);
 }
});

test('oversized known related scope is signaled, while unreturned verification is not',t=>{
 const f=fixture(t);fs.writeFileSync(path.join(f.wiki,'Report.md'),intro+'## Results\nvioletmark passed.\n## Limitations\n'+('unmeasured boundary. '.repeat(250))+'\n');
 const r=retrieve(f,{budget:12000});assert.match(all(r),/violetmark passed/);assert.equal(r.requirements.filter(x=>x==='verification-context-incomplete').length,1);assert.equal(r.truncated,true);
 const miss=retrieve(f,{query:'unmatchedtoken',budget:1500});assert.ok(!miss.requirements.includes('verification-context-incomplete'));
});

test('BOM/CRLF/UTF16 originals and refs survive context closure without new body reads',t=>{
 const f=fixture(t),raw=('\ufeff---\nnote: metadata\n---\n'+intro+'## Results\nvioletmark 😀 passed.\n## Limitations\nUnexercised boundary.\n').replaceAll('\n','\r\n'),file=path.join(f.wiki,'Report.md');fs.writeFileSync(file,raw);
 const read=fs.readFileSync,canonical=fs.realpathSync(file);let reads=0;
 fs.readFileSync=function(target,...args){if(String(target)===canonical)reads++;return read.call(this,target,...args);};
 let r;try{r=retrieve(f);}finally{fs.readFileSync=read;}
 assert.equal(reads,2,'one indexed body read and one accepted-original hash check');assert.match(all(r),/Unexercised boundary/);r.results.forEach(verify);
 const hit=queryMemory({...f.args,query:'violetmark',budget:6000}).results[0],original=readMemory({...f.args,ref:hit.ref,budget:6000});assert.equal(original.hash,createHash('sha256').update(raw).digest('hex'));
});


test('a pure unverified-scope heading is not positive verification evidence',t=>{
 const f=fixture(t);fs.writeFileSync(path.join(f.wiki,'Report.md'),intro+'## 미검증 범위\nvioletmark is untested.\n'+('unexamined case. '.repeat(100))+'\n');
 const r=retrieve(f,{budget:2600});assert.equal(r.status,'MATCH');assert.ok(!r.requirements.includes('verification-context-incomplete'));
});

test('compact fallback keeps the incomplete-context signal inside the same shared budget',t=>{
 const f=fixture(t,true);fs.writeFileSync(path.join(f.wiki,'Report.md'),intro+'## Results\nvioletmark passed.\n## Limitations\n'+('unmeasured boundary. '.repeat(250))+'\n');
 for(let i=0;i<3;i++)fs.writeFileSync(path.join(f.wiki,`bad-${i}-${'w'.repeat(170)}.md`),Buffer.alloc(1_048_577,120));
 const budget=2000,r=retrieve(f,{budget});assert.equal(r.status,'MATCH');assert.equal(r.results.length,1);assert.ok(r.omittedByBudget>0);assert.deepEqual(r.requirements,['verification-context-incomplete']);assert.equal(r.truncated,true);assert.ok(Buffer.byteLength(JSON.stringify(r))<=budget);r.results.forEach(verify);
});

test('changed verification evidence remains STALE without leaking an omission signal',t=>{
 const f=fixture(t),file=path.join(f.wiki,'Report.md');fs.writeFileSync(file,intro+'## Results\nvioletmark passed.\n## Limitations\nUnverified boundary.\n');
 const read=fs.readFileSync,canonical=fs.realpathSync(file);let reads=0,r;
 fs.readFileSync=function(target,...args){const value=read.call(this,target,...args);return String(target)===canonical&&++reads===2?Buffer.from('changed source'):value;};
 try{r=retrieve(f);}finally{fs.readFileSync=read;}
 assert.equal(r.status,'STALE');assert.deepEqual(r.results,[]);assert.ok(!r.requirements.includes('verification-context-incomplete'));assert.equal(r.answerVerified,false);
});

for(const closed of [true,false]){
 test(`source Markdown ${closed?'closed':'unclosed'} frontmatter stays searchable but nonstructural`,t=>{
  const f=fixture(t),raw='---\ntitle: alpha_metadata\n## Results\nalpha_metadata recorded.\n'+(closed?'---\n# Body\nordinary body\n':'## Limitations\n'+('unexamined boundary. '.repeat(250)));
  fs.writeFileSync(path.join(f.source,'README.md'),raw);
  const r=retrieve(f,{mode:'code',file:'README.md',query:'alpha_metadata',budget:6000});
  assert.equal(r.status,'MATCH');assert.match(all(r),/title: alpha_metadata/);assert.ok(!r.requirements.includes('verification-context-incomplete'));r.results.forEach(verify);
 });
}

test('CRLF fences retain literal fake headings through a shorter closing fence',t=>{
 const f=fixture(t),raw=(intro+'## Results\nvioletmark passed.\n````js\n## Fake verification\n```\n## Fake limitations\n````\n## Limitations\nReal CRLF caveat.\n').replaceAll('\n','\r\n');
 fs.writeFileSync(path.join(f.wiki,'Report.md'),raw);
 const r=retrieve(f);assert.match(all(r),/Real CRLF caveat/);assert.match(all(r),/Fake verification/);assert.match(all(r),/Fake limitations/);assert.ok(!r.requirements.includes('verification-context-incomplete'));r.results.forEach(verify);
});

test('specific results outrank a broad verification title and unrelated background',t=>{
 const f=fixture(t);fs.writeFileSync(path.join(f.wiki,'Work.md'),'# Verification report\n\n## Background\n'+('unrelated background '.repeat(300))+'\n\n## Test results\nvioletmark checks passed.\n\n## Limitations\ndevice remains untested.\n');
 const r=retrieve(f,{query:'violetmark verification'});assert.equal(r.status,'MATCH');assert.match(all(r),/device remains untested/);assert.doesNotMatch(all(r),/unrelated background/);assert.ok(!r.requirements.includes('verification-context-incomplete'));r.results.forEach(verify);
});

test('ancestor caveats cannot be borrowed across an unrelated child topic',t=>{
 const f=fixture(t);fs.writeFileSync(path.join(f.wiki,'Work.md'),intro+'## Results\n### Observation\nvioletmark passed.\n### Architecture\nUnrelated architecture details.\n## Limitations\nAncestor caveat beyond another topic.\n');
 const r=retrieve(f);assert.match(all(r),/violetmark passed/);assert.doesNotMatch(all(r),/Unrelated architecture/);assert.doesNotMatch(all(r),/Ancestor caveat/);assert.ok(!r.requirements.includes('verification-context-incomplete'));r.results.forEach(verify);
});

test('spare budget supplies the exact omitted same-file scope without another body read',t=>{
 const f=fixture(t),raw=intro+'## Results\nvioletmark passed.\n## Limitations\n'+('unmeasured boundary. '.repeat(250))+'\n',file=path.join(f.wiki,'Report.md');fs.writeFileSync(file,raw);
 const read=fs.readFileSync,canonical=fs.realpathSync(file);let reads=0,r;
 fs.readFileSync=function(target,...args){if(String(target)===canonical)reads++;return read.call(this,target,...args);};
 try{r=retrieve(f);}finally{fs.readFileSync=read;}
 assert.equal(reads,2);assert.equal(r.status,'MATCH');assert.deepEqual(r.requirements,['verification-context-incomplete']);assert.equal(r.truncated,true);
 assert.equal(r.contextNavigation.ranked,false);assert.equal(r.contextNavigation.truncated,false);assert.equal(r.contextNavigation.sections.length,1);
 const p=r.contextNavigation.sections[0],from=raw.indexOf('## Limitations');
 assert.deepEqual(p,{path:r.results[0].path,start:raw.slice(0,from).split('\n').length,end:raw.slice(0,-1).split('\n').length,offsets:{unit:'utf16',from,to:raw.length}});
 assert.equal('text' in p,false);assert.equal('numberedText' in p,false);assert.equal(r.results[0].offsets.to,from);r.results.forEach(verify);
 assert.ok(Buffer.byteLength(JSON.stringify(r))<=6000);
});

test('no pointer fits a tight response but mandatory signal and original remain',t=>{
 const f=fixture(t,true);fs.writeFileSync(path.join(f.wiki,'Report.md'),intro+'## Results\nvioletmark '+'.'.repeat(220)+'\n## Limitations\n'+('unmeasured boundary. '.repeat(250))+'\n');
 const budget=1500,r=retrieve(f,{budget});assert.equal(r.status,'MATCH');assert.equal(r.results.length,1);assert.match(all(r),/violetmark/);assert.deepEqual(r.requirements,['verification-context-incomplete']);assert.equal(r.truncated,true);assert.equal('contextNavigation' in r,false);assert.ok(Buffer.byteLength(JSON.stringify(r))<=budget);r.results.forEach(verify);
});

test('omitted navigation is capped without displacing any returned evidence',t=>{
 const f=fixture(t);
 for(let i=0;i<5;i++)fs.writeFileSync(path.join(f.wiki,`Report${i}.md`),intro+`## Results\nvioletmark passed case ${i}.\n## Limitations\n`+('unmeasured boundary. '.repeat(250))+'\n');
 const r=retrieve(f,{limit:10,budget:24000});assert.equal(r.results.length,5);assert.equal(r.contextNavigation.sections.length,4);assert.equal(r.contextNavigation.truncated,true);assert.equal(new Set(r.contextNavigation.sections.map(p=>p.path)).size,4);
 for(const p of r.contextNavigation.sections)assert.ok(r.results.some(e=>e.path===p.path));
 assert.deepEqual(r.requirements,['verification-context-incomplete']);assert.ok(Buffer.byteLength(JSON.stringify(r))<=24000);r.results.forEach(verify);
});

test('missing navigation subtracts accepted UTF16 slices instead of widening partial rows',t=>{
 const f=fixture(t),raw=('\ufeff'+intro+'## Results\n'+'x'.repeat(1800)+' 😀 violetmark '+'y'.repeat(3200)+'\n## Limitations\nUnmeasured boundary.\n').replaceAll('\n','\r\n');
 fs.writeFileSync(path.join(f.wiki,'Report.md'),raw);
 const r=retrieve(f,{budget:6000});assert.equal(r.results.length,1);const e=r.results[0];assert.ok(e.offsets.from>raw.indexOf('## Results'));assert.notEqual(raw[e.offsets.from-1],'\n');assert.notEqual(raw[e.offsets.to-1],'\n');
 const expected=[{from:raw.indexOf('## Results'),to:e.offsets.from},{from:e.offsets.to,to:raw.length}];
 assert.equal(r.contextNavigation.sections.length,2);
 r.contextNavigation.sections.forEach((p,i)=>{assert.equal(p.path,e.path);assert.deepEqual(p.offsets,{unit:'utf16',...expected[i]});assert.equal(p.start,raw.slice(0,expected[i].from).split('\n').length);assert.equal(p.end,raw.slice(0,expected[i].to-1).split('\n').length);assert.equal(p.offsets.from<e.offsets.to&&p.offsets.to>e.offsets.from,false);});
 assert.equal(r.contextNavigation.truncated,false);r.results.forEach(verify);
});


test('all accepted same-file intervals are subtracted and overlapping obligations deduplicated',t=>{
 const f=fixture(t),raw=intro+'## Results\n'+Array.from({length:20},(_,i)=>`violetmark sample ${i} ${'observed '.repeat(8)}`).join('\n')+'\n## Limitations\n'+('unmeasured boundary. '.repeat(250))+'\n';
 fs.writeFileSync(path.join(f.wiki,'Report.md'),raw);
 const r=retrieve(f,{budget:6000});assert.equal(r.results.length,2);assert.equal(r.contextNavigation.sections.length,1);
 const pointer=r.contextNavigation.sections[0];assert.deepEqual(pointer.offsets,{unit:'utf16',from:raw.indexOf('## Limitations'),to:raw.length});assert.equal(r.contextNavigation.truncated,false);
 for(const e of r.results){assert.equal(pointer.offsets.from<e.offsets.to&&pointer.offsets.to>e.offsets.from,false);verify(e);}
});
