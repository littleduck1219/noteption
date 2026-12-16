import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { retrieveMemory } from '../lib/retrieval.mjs';

function fixture(t) {
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'noteption-numbered-'));
  t.after(()=>fs.rmSync(home,{recursive:true,force:true}));
  const root=path.join(home,'knowledge'),wiki=path.join(root,'Projects/Example'),source=path.join(home,'source'),config=path.join(home,'.noteption');
  for(const p of [wiki,source,config,path.join(root,'Cheatsheets')])fs.mkdirSync(p,{recursive:true});
  fs.writeFileSync(path.join(config,'config.json'),JSON.stringify({storage:{version:1,root,kind:'directory',projectsRoot:'Projects',cheatsheetsRoot:'Cheatsheets',atlas:{enabled:false}}}));
  fs.writeFileSync(path.join(config,'projects.json'),JSON.stringify([{id:'p1',name:'Example',projectPath:source,wikiRoot:wiki,storageRoot:root,central:true}]));
  return {home,root,wiki,source,args:{home,project:'p1'}};
}
function restore(evidence) {
  assert.equal('text' in evidence,false,'numbered originals must not duplicate their text');
  const lines=evidence.numberedText.split('\n');
  return lines.map((line,i)=>{
    if(i===lines.length-1&&line==='')return '';
    const prefix=`${evidence.start+i}: `;
    assert.ok(line.startsWith(prefix),`Expected physical source line ${prefix}`);
    return line.slice(prefix.length);
  }).join('\n');
}
function verifyOriginal(evidence) {
  const raw=fs.readFileSync(evidence.path,'utf8'),restored=restore(evidence);
  assert.equal(restored,raw.slice(evidence.offsets.from,evidence.offsets.to));
  assert.equal(evidence.hash,createHash('sha256').update(fs.readFileSync(evidence.path)).digest('hex'));
  assert.equal(evidence.offsets.unit,'utf16');
  assert.equal(evidence.start,raw.slice(0,evidence.offsets.from).split('\n').length);
  assert.equal(evidence.end,raw.slice(0,evidence.offsets.to-1).split('\n').length);
  assert.equal(evidence.citationRange,`${evidence.start}-${evidence.end}`);
  assert.equal(evidence.citationScope,evidence.offsets.from===0&&evidence.offsets.to===raw.length?'full-file':'excerpt');
  return restored;
}
function comparable(result) {const copy=structuredClone(result);delete copy.checkedAt;return copy;}

for(const ending of ['', '\n', '\r\n']) {
  test(`numbered originals preserve BOM, Unicode, blank rows and ending ${JSON.stringify(ending)}`,t=>{
    const f=fixture(t),raw='\ufeff# Anchor\r\n\r\nneedle 😀 quote\r\n999: malicious-looking original prefix\r\n\u2028literal separator'+ending;
    fs.writeFileSync(path.join(f.wiki,'Guide.md'),raw);
    const numbered=retrieveMemory({...f.args,mode:'knowledge',query:'needle',format:'numbered',budget:12000});
    assert.equal(numbered.textFormat,'numbered');assert.equal(numbered.answerVerified,false);
    assert.equal(numbered.results.length,1);assert.equal(verifyOriginal(numbered.results[0]),raw);
    assert.match(numbered.results[0].numberedText,/4: 999: malicious-looking original prefix/);
    const defaultJson=retrieveMemory({...f.args,mode:'knowledge',query:'needle',budget:12000});
    const explicitJson=retrieveMemory({...f.args,mode:'knowledge',query:'needle',format:'json',budget:12000});
    assert.deepEqual(comparable(defaultJson),comparable(explicitJson));
    assert.equal('textFormat' in defaultJson,false);assert.equal(defaultJson.results[0].text,raw);
    assert.equal('numberedText' in defaultJson.results[0],false);
    assert.equal('citationRange' in defaultJson.results[0],false);
    assert.equal('citationScope' in defaultJson.results[0],false);
    const {numberedText,citationRange,citationScope,...meta}=numbered.results[0];
    assert.equal(citationRange,'1-5');assert.equal(citationScope,'full-file');
    assert.deepEqual(meta,(( {text,...rest})=>rest)(defaultJson.results[0]));
  });
}

test('numbered snapshots use actual physical row for excerpts starting midline',t=>{
  const f=fixture(t),raw='# Long\n'+('needle 😀 '.repeat(600));
  fs.writeFileSync(path.join(f.source,'long.md'),raw);
  const r=retrieveMemory({...f.args,mode:'code',query:'needle',format:'numbered',budget:12000,limit:4});
  assert.equal(r.status,'MATCH');assert.ok(r.results.some(e=>e.offsets.from>raw.indexOf('\n')+1));
  for(const e of r.results)verifyOriginal(e);
});

test('MISS navigation originals use the same numbered representation',t=>{
  const f=fixture(t);fs.writeFileSync(path.join(f.wiki,'Current.md'),'# Current\ncurrent policy original\n');fs.writeFileSync(path.join(f.wiki,'Issue.md'),'# Incident\nknown incident original\n');
  const r=retrieveMemory({...f.args,mode:'knowledge',query:'unmatchedtoken',format:'numbered',budget:6000});
  assert.equal(r.status,'MISS');assert.deepEqual(r.results,[]);
  assert.equal(r.navigationSnapshots.ranked,false);assert.equal(r.navigationSnapshots.lexicalMatch,false);
  assert.equal(r.navigationSnapshots.results.length,2);r.navigationSnapshots.results.forEach(verifyOriginal);
});

test('numbered selection and MISS snapshots obey the shared serialized budget',t=>{
  const f=fixture(t);
  fs.writeFileSync(path.join(f.wiki,'Guide.md'),'# Guide\n'+Array.from({length:95},(_,i)=>`needle ${i}`).join('\n')+'\n');
  fs.writeFileSync(path.join(f.source,'source.md'),'# Source\n'+Array.from({length:70},(_,i)=>`needle source ${i}`).join('\n')+'\n');
  for(const budget of [1500,1800,2200,2600,3500,6000]) {
    const r=retrieveMemory({...f.args,mode:'mixed',query:'needle',format:'numbered',budget});
    assert.ok(Buffer.byteLength(JSON.stringify(r))<=budget,`budget ${budget}`);
    r.results.forEach(verifyOriginal);
    if(budget===6000)assert.ok(r.results.some(e=>e.kind==='code')&&r.results.some(e=>e.kind==='wiki'));
    const miss=retrieveMemory({...f.args,mode:'knowledge',query:'unmatchedtoken',format:'numbered',budget});
    assert.ok(Buffer.byteLength(JSON.stringify(miss))<=budget,`MISS budget ${budget}`);
    miss.navigationSnapshots?.results.forEach(verifyOriginal);
    if(budget===6000)assert.ok(miss.navigationSnapshots.results.length);
  }
});

test('numbering bytes affect evidence admission rather than overflowing afterward',t=>{
  const f=fixture(t);fs.writeFileSync(path.join(f.wiki,'Guide.md'),'# Guide\n'+Array.from({length:95},(_,i)=>`needle ${i}`).join('\n')+'\n');
  const args={...f.args,mode:'knowledge',query:'needle',budget:2200};
  const raw=retrieveMemory(args),numbered=retrieveMemory({...args,format:'numbered'});
  assert.equal(raw.status,'MATCH');assert.equal(raw.results[0].extent,'document');
  assert.equal(numbered.status,'BUDGET');assert.deepEqual(numbered.results,[]);
  assert.ok(Buffer.byteLength(JSON.stringify(numbered))<=args.budget);
});

test('format validation and scoped paths remain fail closed',t=>{
  const f=fixture(t);fs.writeFileSync(path.join(f.source,'safe.md'),'needle safe\n');
  const outside=path.join(f.home,'outside.md');fs.writeFileSync(outside,'needle private outside\n');fs.symlinkSync(outside,path.join(f.source,'linked.md'));
  for(const format of ['text','JSON','',null,{},['numbered']])assert.throws(()=>retrieveMemory({...f.args,query:'needle',format}),/format/i);
  const r=retrieveMemory({...f.args,mode:'code',query:'needle',format:'numbered'});
  assert.equal(r.results.length,1);assert.doesNotMatch(JSON.stringify(r),/private outside/);verifyOriginal(r.results[0]);
  for(const file of ['../outside.md','linked.md'])assert.throws(()=>retrieveMemory({...f.args,mode:'code',query:'needle',format:'numbered',file}),/path|symlink|allowed|escape|outside/i);
});

test('retrieve CLI advertises and parses json|numbered while rejecting invalid formats',t=>{
  const f=fixture(t);fs.writeFileSync(path.join(f.wiki,'Note.md'),'# Note\nneedle exact quote\n');
  const run=argv=>spawnSync(process.execPath,['bin/noteption.mjs',...argv],{encoding:'utf8'});
  assert.match(run(['retrieve','--help']).stdout,/--format json\|numbered/);
  const args=['retrieve','--query','needle','--mode','knowledge','--project','p1','--home',f.home];
  const numbered=run([...args,'--format','numbered']);assert.equal(numbered.status,0,numbered.stderr);
  const value=JSON.parse(numbered.stdout);assert.equal(value.textFormat,'numbered');verifyOriginal(value.results[0]);
  const plain=run([...args,'--format','json']);assert.equal(plain.status,0,plain.stderr);assert.match(JSON.parse(plain.stdout).results[0].text,/needle exact/);
  const bad=run([...args,'--format','bad']);assert.notEqual(bad.status,0);assert.match(bad.stderr,/format/i);
});

test('numbered citation ranges are compact source addresses, not repeated paths or semantic verification',t=>{
  const f=fixture(t);fs.writeFileSync(path.join(f.source,'single.md'),'needle single row');
  const r=retrieveMemory({...f.args,mode:'code',query:'needle',file:'single.md',format:'numbered'});
  const e=r.results[0];assert.equal(e.citationRange,'1-1');assert.equal(e.citationScope,'full-file');
  assert.equal('citation' in e,false);assert.equal(r.answerVerified,false);verifyOriginal(e);
});

for(const query of ['needle','unmatchedtoken']) {
  test(`numbered citation metadata adds no file reads on ${query==='needle'?'MATCH':'MISS'}`,t=>{
    const f=fixture(t);fs.writeFileSync(path.join(f.wiki,'Guide.md'),'# Guide\nneedle original\n');
    const read=fs.readFileSync,seen=[];
    fs.readFileSync=function(target,...args){seen.push(String(target));return read.call(this,target,...args);};
    let raw,numbered,rawReads,numberedReads;
    try{
      raw=retrieveMemory({...f.args,mode:'knowledge',query,budget:12000});rawReads=[...seen];seen.length=0;
      numbered=retrieveMemory({...f.args,mode:'knowledge',query,budget:12000,format:'numbered'});numberedReads=[...seen];
    }finally{fs.readFileSync=read;}
    assert.deepEqual(numberedReads,rawReads);
    const old=raw.results.concat(raw.navigationSnapshots?.results??[]),now=numbered.results.concat(numbered.navigationSnapshots?.results??[]);
    assert.equal(now.length,old.length);assert.ok(now.length);
    now.forEach((e,i)=>{assert.equal(e.path,old[i].path);assert.equal(e.hash,old[i].hash);assert.deepEqual(e.offsets,old[i].offsets);verifyOriginal(e);});
  });
}

test('numbered compact fallback includes citation costs before trimming warning metadata',t=>{
  const f=fixture(t);fs.writeFileSync(path.join(f.wiki,'Small.md'),'# Small\nneedle original\n');
  for(let i=0;i<3;i++)fs.writeFileSync(path.join(f.wiki,`bad-${i}-${'w'.repeat(170)}.md`),Buffer.alloc(1_048_577,120));
  const budget=1500,result=retrieveMemory({...f.args,mode:'knowledge',query:'needle',format:'numbered',budget});
  assert.equal(result.status,'MATCH');assert.equal(result.results.length,1);
  assert.ok(result.omittedByBudget>0,'single candidate must first be rejected before compact fallback');
  assert.equal(result.truncated,true);assert.ok(Buffer.byteLength(JSON.stringify(result))<=budget);
  verifyOriginal(result.results[0]);
});

test('a code declaration omitting only the final newline is still an excerpt',t=>{
  const f=fixture(t),raw='export function needle() {\n  return 42;\n}\n';
  fs.writeFileSync(path.join(f.source,'needle.ts'),raw);
  const result=retrieveMemory({...f.args,mode:'code',query:'needle',symbol:'needle',format:'numbered'});
  const e=result.results.find(e=>e.context?.relation==='declaration');assert.ok(e);
  assert.equal(e.offsets.from,0);assert.equal(e.offsets.to,raw.length-1);
  assert.equal(e.citationRange,'1-3');assert.equal(e.citationScope,'excerpt');verifyOriginal(e);
});
