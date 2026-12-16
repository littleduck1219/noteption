import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { rootInstructionFiles, formatRootInstructions } from '../lib/root-instructions.mjs';

const names=['AGENTS.md','CLAUDE.md','CODEX.md','.noteption/CODEX.md','.ai-os/CODEX.md'];
function fixture(t){
 const base=fs.mkdtempSync(path.join(os.tmpdir(),'noteption-instructions-'));t.after(()=>fs.rmSync(base,{recursive:true,force:true}));
 const root=path.join(base,'project'),home=path.join(base,'home');fs.mkdirSync(root);fs.mkdirSync(home);return {base,root,home};
}
test('checks only the fixed root instruction paths without reading their bodies',t=>{
 const f=fixture(t);fs.writeFileSync(path.join(f.root,'AGENTS.md'),'SECRET BODY NEVER READ');fs.mkdirSync(path.join(f.root,'.noteption'));fs.writeFileSync(path.join(f.root,'.noteption/CODEX.md'),'ANOTHER SECRET');fs.mkdirSync(path.join(f.root,'nested'));fs.writeFileSync(path.join(f.root,'nested/CLAUDE.md'),'nested');
 const read=fs.readFileSync;fs.readFileSync=()=>{throw new Error('body read forbidden');};let value;try{value=rootInstructionFiles(f.root,f.home);}finally{fs.readFileSync=read;}
 assert.equal(value.root,fs.realpathSync(f.root));assert.deepEqual(value.found,['AGENTS.md','.noteption/CODEX.md']);assert.deepEqual(value.absent,['CLAUDE.md','CODEX.md','.ai-os/CODEX.md']);assert.deepEqual(value.unknown,[]);assert.ok(!JSON.stringify(value).includes('SECRET'));
});
test('complete absence applies to root paths only and the compact hint discloses nested scopes',t=>{
 const f=fixture(t),value=rootInstructionFiles(f.root,f.home);assert.deepEqual(value.absent,names);assert.deepEqual(value.found,[]);const hint=formatRootInstructions(value);for(const name of names)assert.ok(hint.includes(name));assert.match(hint,/snapshot/i);assert.match(hint,/nested/i);assert.ok(!hint.includes(f.root));assert.ok(Buffer.byteLength(hint)<=250);
});
test('symlink parents and leaves remain unknown and targets are never probed',t=>{
 const f=fixture(t);fs.mkdirSync(path.join(f.home,'private'));fs.writeFileSync(path.join(f.home,'private/CODEX.md'),'secret');fs.symlinkSync(path.join(f.home,'private'),path.join(f.root,'.noteption'));fs.symlinkSync(path.join(f.home,'private/CODEX.md'),path.join(f.root,'CODEX.md'));
 const stat=fs.lstatSync,calls=[];fs.lstatSync=(p,...rest)=>{calls.push(String(p));return stat(p,...rest);};let value;try{value=rootInstructionFiles(f.root,f.home);}finally{fs.lstatSync=stat;}
 assert.deepEqual(value.unknown,['CODEX.md','.noteption/CODEX.md']);assert.ok(!calls.some(p=>p.startsWith(fs.realpathSync(f.home)+path.sep)));assert.ok(!calls.includes(path.join(fs.realpathSync(f.root),'.noteption/CODEX.md')));
});
test('permission errors and directory-shaped instruction paths are not reported absent',t=>{
 const f=fixture(t);fs.mkdirSync(path.join(f.root,'AGENTS.md'));const stat=fs.lstatSync;fs.lstatSync=(p,...rest)=>{if(String(p)===path.join(fs.realpathSync(f.root),'CLAUDE.md'))throw Object.assign(new Error('denied'),{code:'EACCES'});return stat(p,...rest);};let value;try{value=rootInstructionFiles(f.root,f.home);}finally{fs.lstatSync=stat;}
 assert.deepEqual(value.unknown,['AGENTS.md','CLAUDE.md']);assert.ok(!value.absent.includes('AGENTS.md'));assert.match(formatRootInstructions(value),/unknown: AGENTS.md, CLAUDE.md/);
});
test('home, filesystem root and unavailable cwd return no hint before known-file probes',t=>{
 const f=fixture(t),stat=fs.lstatSync,calls=[];fs.lstatSync=(p,...rest)=>{calls.push(String(p));return stat(p,...rest);};try{
 assert.equal(rootInstructionFiles(f.home,f.home),null);assert.equal(rootInstructionFiles(path.parse(f.root).root,f.home),null);assert.equal(rootInstructionFiles(path.join(f.base,'missing'),f.home),null);
 }finally{fs.lstatSync=stat;}
 assert.equal(calls.length,0);assert.equal(formatRootInstructions(null),'');
});
test('non-directory parent makes a child absent, and canonical cwd aliases use the same root',t=>{
 const f=fixture(t);fs.writeFileSync(path.join(f.root,'.noteption'),'not a directory');fs.symlinkSync(f.root,path.join(f.base,'alias'));const value=rootInstructionFiles(path.join(f.base,'alias'),f.home);assert.equal(value.root,fs.realpathSync(f.root));assert.ok(value.absent.includes('.noteption/CODEX.md'));
});
test('a root that becomes unavailable during probing leaves every entry unknown',t=>{
 const f=fixture(t),root=fs.realpathSync(f.root),stat=fs.lstatSync;let rootCalls=0;
 fs.lstatSync=(p,...rest)=>{if(String(p)===root&&++rootCalls>1)throw Object.assign(new Error('root removed'),{code:'ENOENT'});return stat(p,...rest);};let value;try{value=rootInstructionFiles(f.root,f.home);}finally{fs.lstatSync=stat;}
 assert.deepEqual(value.unknown,names);assert.deepEqual(value.absent,[]);assert.deepEqual(value.found,[]);
});
test('an unavailable home guard omits the hint rather than probing a possibly personal root',t=>{
 const f=fixture(t),stat=fs.lstatSync,calls=[];fs.lstatSync=(p,...rest)=>{calls.push(String(p));return stat(p,...rest);};try{assert.equal(rootInstructionFiles(f.root,path.join(f.base,'missing-home')),null);}finally{fs.lstatSync=stat;}
 assert.equal(calls.length,0);
});
