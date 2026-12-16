import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {readSourceRange} from '../lib/retrieval.mjs';
const cli=fileURLToPath(new URL('../bin/noteption.mjs',import.meta.url));
const run=(args,options={})=>spawnSync(process.execPath,[...(options.nodeArgs??[]),cli,'source-read',...args],{encoding:'utf8',timeout:15000});
function fixture(t,text='// 😀한\r\nexport const value = "é";\r\n'){
 const home=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'noteption-source-read-cli-')));t.after(()=>fs.rmSync(home,{recursive:true,force:true}));
 const source=path.join(home,'source'),profile=path.join(home,'.noteption');fs.mkdirSync(source);fs.mkdirSync(profile);fs.writeFileSync(path.join(profile,'projects.json'),JSON.stringify([{id:'p1',name:'Example',projectPath:source,storageRoot:path.join(home,'storage'),wikiRoot:path.join(home,'storage/wiki')}]));fs.writeFileSync(path.join(source,'a.ts'),text);
 return {home,source,text,args:['--home',home,'--project-path',source,'--file','a.ts','--start','1','--end','2']};
}
function snapshot(root){return Object.fromEntries(fs.readdirSync(root,{recursive:true}).filter(p=>fs.lstatSync(path.join(root,p)).isFile()).map(p=>[p,fs.readFileSync(path.join(root,p)).toString('base64')]));}
function rejected(args){const r=run(args);assert.notEqual(r.status,0,JSON.stringify(args));assert.equal(r.stdout,'');assert.match(r.stderr,/error:/);return r;}
test('source-read CLI matches exact API numbered original, UTF16 anchors/hash and stays read only',t=>{
 const f=fixture(t),before=snapshot(f.home),api=readSourceRange({home:f.home,projectPath:f.source,file:'a.ts',start:1,end:2,budget:12000});
 const r=run(f.args);assert.equal(r.status,0,r.stderr);assert.equal(r.stderr,'');assert.deepEqual(JSON.parse(r.stdout),api);
 const hash=api.results[0].hash;const named=run(['--home',f.home,'--project','p1','--file','a.ts','--start','1','--end','2','--expected-hash',hash]);assert.equal(named.status,0,named.stderr);assert.deepEqual(JSON.parse(named.stdout),api);assert.deepEqual(snapshot(f.home),before);
});
test('source-read help and main help describe bounded exact reads',()=>{
 for(const flag of ['--help','-h']){const r=run([flag]);assert.equal(r.status,0,r.stderr);assert.match(r.stdout,/source-read/);assert.match(r.stdout,/12000/);assert.equal(r.stderr,'');}
 const r=spawnSync(process.execPath,[cli,'--help'],{encoding:'utf8'});assert.match(r.stdout,/source-read/);
});
test('strict flags required values duplicate selectors and lexical numeric safety',t=>{
 const f=fixture(t);
 for(const flags of [[],['--file','a.ts'],['--file','a.ts','--start','1'],[...f.args,'--unknown','x'],[...f.args,'--file','b.ts'],[...f.args,'--project','p1'],[...f.args,'--help'],[...f.args,'--callees'],[...f.args,'--budget'],[...f.args,'positional']])rejected(flags);
 for(const value of ['0','-1','1.5','1e2','0x10','Infinity','NaN','9007199254740992',' 1','+1']){
  for(const flag of ['--start','--end','--budget']){const args=[...f.args];if(flag==='--budget')args.push(flag,value);else args[args.indexOf(flag)+1]=value;rejected(args);}
 }
});
test('range cap unsafe paths symlinks mismatched hashes and malformed budgets fail',t=>{
 const f=fixture(t);fs.symlinkSync(path.join(f.source,'a.ts'),path.join(f.source,'link.ts'));
 for(const [flag,value]of [['--file','../a.ts'],['--file','link.ts'],['--end','201'],['--expected-hash','0'.repeat(64)],['--budget','1499'],['--budget','24001']]){const args=[...f.args];const i=args.indexOf(flag);if(i<0)args.push(flag,value);else args[i+1]=value;rejected(args);}
});
test('default12000 includes over6000-byte exact range and explicit overflow offers numeric remedy',t=>{
 const f=fixture(t,'// '+'한'.repeat(2600)+'\n');f.args[f.args.indexOf('--end')+1]='1';const r=run(f.args);assert.equal(r.status,0,r.stderr);assert.ok(Buffer.byteLength(r.stdout)>6000);assert.deepEqual(JSON.parse(r.stdout),readSourceRange({home:f.home,projectPath:f.source,file:'a.ts',start:1,end:1,budget:12000}));
 const low=rejected([...f.args,'--budget','6000']);const e=JSON.parse(low.stderr.trim().replace(/^error: /,'')).error;assert.equal(e.code,'SOURCE_RANGE_BUDGET_EXCEEDED');assert.equal(e.budget,6000);assert.ok(e.requiredBytes>6000);assert.ok(Number.isInteger(e.suggestedBudget)&&e.suggestedBudget>=e.requiredBytes&&e.suggestedBudget<=24000);assert.equal(e.retry,'increase_budget');
 fs.writeFileSync(path.join(f.source,'a.ts'),'x'.repeat(26000));const big=rejected(f.args),b=JSON.parse(big.stderr.trim().replace(/^error: /,'')).error;assert.equal(b.suggestedBudget,null);assert.equal(b.retry,'narrow_range');assert.equal(b.maxBudget,24000);
});
test('forged budget-shaped backend errors do not disclose trusted numeric metadata',t=>{
 const f=fixture(t);const preload=`import fs from 'node:fs';const read=fs.readFileSync;fs.readFileSync=function(file,...args){if(String(file)===${JSON.stringify(path.join(f.source,'a.ts'))})throw Object.create({code:'SOURCE_RANGE_BUDGET_EXCEEDED',budget:6000,requiredBytes:9999,maxBudget:24000,message:'ordinary source failure'});return read.call(this,file,...args);};`;
 const r=run(f.args,{nodeArgs:['--import','data:text/javascript,'+encodeURIComponent(preload)]});assert.notEqual(r.status,0);assert.equal(r.stdout,'');assert.ok(!r.stderr.includes('SOURCE_RANGE_BUDGET_EXCEEDED'));assert.ok(!r.stderr.includes('requiredBytes'));
});
