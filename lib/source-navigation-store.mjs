// Validated path access with observed replacement detection. This relies on
// user-controlled stable ancestors; Node has no directory-relative rename API.
import fs from 'node:fs';
import path from 'node:path';
import {createHash,randomBytes} from 'node:crypto';
import {sourceDocuments} from './source-retrieval.mjs';
import {buildSourceNavigationIndex,validateSourceNavigationIndex,lookupSourceNavigation} from './source-navigation-index.mjs';
const MAX=16*1048576;
const hash=v=>createHash('sha256').update(v).digest('hex');
const same=(a,b)=>a.dev===b.dev&&a.ino===b.ino;
const stamp=(a,b)=>same(a,b)&&a.size===b.size&&a.mtimeMs===b.mtimeMs&&a.ctimeMs===b.ctimeMs;
function fail(){throw new Error('Navigation path or registration changed or is unsafe');}
function directories(root){
 const result=[];let current=path.parse(path.resolve(root)).root;
 for(const part of path.resolve(root).split(path.sep).filter(Boolean)){
  current=path.join(current,part);const s=fs.lstatSync(current);
  // Standard macOS aliases are canonicalized before retaining identities.
  if(s.isSymbolicLink()&&['/tmp','/var','/etc'].includes(current)){current=fs.realpathSync(current);continue;}
  if(s.isSymbolicLink()||!s.isDirectory())fail();
  result.push({path:current,stat:s,real:fs.realpathSync(current)});
 }
 return result;
}
function check(dirs){for(const d of dirs){const s=fs.lstatSync(d.path);if(s.isSymbolicLink()||!s.isDirectory()||!same(s,d.stat)||fs.realpathSync(d.path)!==d.real)fail();}}
function leaf(file,max){
 const before=fs.lstatSync(file);if(before.isSymbolicLink()||!before.isFile()||before.size>max)fail();
 const fd=fs.openSync(file,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW);
 try{
  const opened=fs.fstatSync(fd);if(!stamp(before,opened)||!opened.isFile())fail();
  const data=Buffer.alloc(Math.min(max+1,opened.size+1));let count=0;
  while(count<data.length){const n=fs.readSync(fd,data,count,data.length-count,null);if(!n)break;count+=n;}
  if(count>max||!stamp(opened,fs.fstatSync(fd))||!stamp(opened,fs.lstatSync(file)))fail();
  const text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(data.subarray(0,count));if(text.includes('\0'))fail();
  return {text,stat:opened};
 }finally{fs.closeSync(fd);}
}
function options(input,lookup){
 if(!input||typeof input!=='object'||Array.isArray(input))throw new Error('Navigation requires options');
 const allowed=new Set(['home','project','projectPath',...(lookup?['query','budget']:[])]);
 for(const k of Object.keys(input))if(!allowed.has(k))throw new Error(`Unsupported navigation option: ${k}`);
 if(typeof input.home!=='string'||!input.home.trim())throw new Error('Navigation requires explicit home');
 if((input.project!==undefined)===(input.projectPath!==undefined))throw new Error('Navigation requires exactly one project selector');
 for(const k of ['project','projectPath'])if(input[k]!==undefined&&(typeof input[k]!=='string'||!input[k].trim()))throw new Error('Invalid project selector');
 if(lookup){if(typeof input.query!=='string'||!input.query.trim())throw new Error('Navigation lookup requires query');const budget=input.budget??12000;if(!Number.isInteger(budget)||budget<384||budget>12000)throw new Error('Navigation budget must be 384..12000');}
}
function context(input,deps){
 const dirs=directories(input.home),home=fs.realpathSync(input.home),dir=path.join(home,'.noteption');dirs.push(...directories(dir));
 const registry=path.join(dir,'projects.json'),registration=leaf(registry,1048576);
 // Reuse the central selector, with wiki reading disabled. Its reads are bracketed
 // by a bounded, no-follow registry snapshot and a byte-for-byte recheck.
 let selected={...input,home};
 if(input.projectPath!==undefined){
  directories(input.projectPath);const wanted=fs.realpathSync(input.projectPath),rows=JSON.parse(registration.text.replace(/^\uFEFF/,''));
  if(!Array.isArray(rows))fail();
  // Lexical selection first prevents probing every unrelated registered tree.
  const matches=rows.filter(p=>p&&typeof p.id==='string'&&typeof p.projectPath==='string'&&[path.resolve(input.projectPath),wanted].includes(path.resolve(p.projectPath)));
  if(matches.length!==1)throw new Error('No unique registered project for source path');
  selected={home,project:matches[0].id};
 }
 const ctx=deps.projectContext(selected,false),p=ctx.project;
 if(typeof p.projectPath!=='string'||!path.isAbsolute(p.projectPath)||!path.isAbsolute(p.wikiRoot)||!path.isAbsolute(p.storageRoot))fail();
 dirs.push(...directories(p.projectPath));
 const sourceRoot=fs.realpathSync(p.projectPath);
 const identity={sourceRoot,projectId:p.id,wikiRoot:path.resolve(p.wikiRoot),storageRoot:path.resolve(p.storageRoot)};
 // Knowledge roots bind registration metadata only; source navigation never opens them.
 function verify(){check(dirs);const now=leaf(registry,1048576);if(!stamp(now.stat,registration.stat)||now.text!==registration.text)fail();const current=deps.projectContext(selected,false).project;if(['id','projectPath','wikiRoot','storageRoot'].some(k=>current[k]!==p[k]))fail();check(dirs);}
 verify();return {home,dir,dirs,identity,verify};
}
function destination(ctx,create){
 const dir=path.join(ctx.dir,'navigation');ctx.verify();
 try{fs.lstatSync(dir);}catch(e){if(e.code!=='ENOENT'||!create)throw e;check(ctx.dirs);fs.mkdirSync(dir,{mode:0o700});}
 const dirs=directories(dir);check(ctx.dirs);ctx.dirs.push(...dirs);
 const file=path.join(dir,hash(JSON.stringify(ctx.identity))+'.json');
 function checkLeaf(){try{const s=fs.lstatSync(file);if(s.isSymbolicLink()||!s.isFile())fail();return s;}catch(e){if(e.code!=='ENOENT')throw e;return null;}}
 checkLeaf();return {dir,file,checkLeaf};
}
function paths(index,ctx,deps){
 for(const f of index.files){const file=deps.guarded(ctx.identity.sourceRoot,f.file);const s=fs.lstatSync(file);if(s.isSymbolicLink()||!s.isFile())fail();}
}
export function buildPreparedNavigationStore(input,deps){
 options(input,false);const ctx=context(input,deps),sourceDirs=[],sourceFiles=[];let unsafe;
 const scoped=sourceDocuments(ctx.identity.sourceRoot,{},file=>{
  try{const relative=path.relative(ctx.identity.sourceRoot,file);if(deps.guarded(ctx.identity.sourceRoot,relative)!==file)fail();sourceDirs.push(...directories(path.dirname(file)));const value=leaf(file,1048576);sourceFiles.push({file,stat:value.stat});return value.text;}catch(e){unsafe=e;throw e;}
 });
 if(unsafe)throw unsafe;
 for(const doc of scoped.documents)doc.hash=hash(doc.text);
 const index=buildSourceNavigationIndex(scoped,ctx.identity),serialized=JSON.stringify(index);if(Buffer.byteLength(serialized)>MAX)fail();
 const dest=destination(ctx,true);let temp,fd,created;
 function verify(){ctx.verify();check(sourceDirs);for(const f of sourceFiles){const s=fs.lstatSync(f.file);if(!s.isFile()||s.isSymbolicLink()||!stamp(s,f.stat))fail();}paths(index,ctx,deps);}
 try{
  verify();temp=path.join(dest.dir,`.${randomBytes(24).toString('hex')}.tmp`);
  fd=fs.openSync(temp,fs.constants.O_WRONLY|fs.constants.O_CREAT|fs.constants.O_EXCL|fs.constants.O_NOFOLLOW,0o600);created=fs.fstatSync(fd);if(!created.isFile())fail();verify();
  const bytes=Buffer.from(serialized);let offset=0;while(offset<bytes.length){const n=fs.writeSync(fd,bytes,offset,bytes.length-offset);if(n<=0)fail();offset+=n;}
  fs.fsyncSync(fd);fs.closeSync(fd);fd=undefined;
  verify();dest.checkLeaf();const current=fs.lstatSync(temp);if(!same(current,created)||!current.isFile()||current.isSymbolicLink())fail();
  fs.renameSync(temp,dest.file);temp=undefined;ctx.verify();
  return {engine:'prepared-source-navigation-build-v1',identity:ctx.identity,files:index.files.length,truncated:index.truncated,snapshot:true,evidence:false,answerVerified:false};
 }finally{
  if(fd!==undefined)fs.closeSync(fd);
  if(temp&&created){try{check(ctx.dirs);const current=fs.lstatSync(temp);if(current.isFile()&&!current.isSymbolicLink()&&same(current,created))fs.unlinkSync(temp);}catch{/* An unverified path is never used for cleanup. */}}
 }
}
export function lookupPreparedNavigationStore(input,deps){
 options(input,true);const ctx=context(input,deps),dest=destination(ctx,false),cached=leaf(dest.file,MAX);let value;try{value=JSON.parse(cached.text);}catch{throw new Error('Invalid navigation cache JSON');}
 const index=validateSourceNavigationIndex(value,ctx.identity);
 const out=lookupSourceNavigation(index,{query:input.query,maxBytes:input.budget??12000});paths(out,ctx,deps);ctx.verify();if(!stamp(cached.stat,fs.lstatSync(dest.file)))fail();return out;
}

/** One selected current source with a no-follow snapshot/recheck; no corpus body scan.
 * Exact cached names describe indexed syntax only, never repository uniqueness.
 */
export function sourceSymbolSnapshotStore(input,deps){
 const ctx=context(input,deps);let file=input.file,cached,cachePath,candidate;
 if(file===undefined){
  const dest=destination(ctx,false);cachePath=dest.file;cached=leaf(cachePath,MAX);
  const index=validateSourceNavigationIndex(cached.text,ctx.identity);
  if(index.truncated||index.files.some(f=>f.truncated))throw new Error('Prepared navigation is truncated; use an exact file');
  const matches=index.files.flatMap(f=>f.symbols.filter(s=>s.name===input.symbol).map(s=>({file:f.file,hash:f.hash,...s})));
  if(matches.length!==1||matches[0].owner!==null)throw new Error('No unique indexed top-level callable; use an exact file');
  candidate=matches[0];file=candidate.file;
 }
 const sourceDirs=[],sourceFiles=[];
 const scoped=sourceDocuments(ctx.identity.sourceRoot,{file},target=>{
  if(deps.guarded(ctx.identity.sourceRoot,file)!==target)fail();
  sourceDirs.push(...directories(path.dirname(target)));const value=leaf(target,1048576);sourceFiles.push({file:target,...value});return value.text;
 });
 if(scoped.documents.length!==1||scoped.truncated||scoped.warnings.length)throw new Error('Source file unavailable');
 const doc=scoped.documents[0];doc.hash=hash(doc.text);
 if(candidate&&candidate.hash!==doc.hash)throw new Error('Prepared source changed; use direct source search');
 function verify(){
  ctx.verify();check(sourceDirs);
  for(const f of sourceFiles){if(deps.guarded(ctx.identity.sourceRoot,doc.relative)!==f.file)fail();const now=leaf(f.file,1048576);if(!stamp(now.stat,f.stat)||now.text!==f.text)fail();}
  if(cached){const now=leaf(cachePath,MAX);if(!stamp(now.stat,cached.stat)||now.text!==cached.text)fail();}
  ctx.verify();check(sourceDirs);
 }
 verify();return {doc,candidate,verify};
}
