import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {sourceNavigation} from './source-retrieval.mjs';

const MAX_REGISTRY_BYTES=1_048_576,MAX_ROWS=5000;
const markers=['.git','package.json','Cargo.toml','pyproject.toml','go.mod','pom.xml','build.gradle','Makefile'];
export function shellQuote(value){return "'"+String(value).replace(/'/g,"'\\''")+"'";}

/** Explicit profile is read-only hook/retrieval configuration, never an OS-home override. */
export function parseHookArguments(argv=[],actualHome=os.homedir()){
 const args=[...argv];let eventName='SessionStart',explicitHome=false,valid=true,requested=actualHome;
 if(args[0]&&!args[0].startsWith('--'))eventName=args.shift();
 while(args.length){
  const flag=args.shift();
  if(flag!=='--home'||explicitHome||!args.length||!args[0]||args[0].startsWith('--')){valid=false;explicitHome=true;break;}
  explicitHome=true;requested=args.shift();
 }
 let home=null;
 if(valid){
  try{
   if(typeof requested!=='string'||/[\0\r\n]/.test(requested))throw new Error('Invalid profile path');
   home=fs.realpathSync(path.resolve(requested));if(!fs.statSync(home).isDirectory())throw new Error('Profile is not a directory');
  }catch{valid=false;}
 }
 return {eventName,explicitHome,profileValid:valid,home:valid?home:null};
}
function plainDirectory(file){const stat=fs.lstatSync(file);return stat.isDirectory()&&!stat.isSymbolicLink()&&fs.realpathSync(file)===file;}
function registered(cwd,home){
 let fd;
 try{
  const dir=path.join(home,'.noteption'),file=path.join(dir,'projects.json');
  if(!plainDirectory(dir))return false;
  const before=fs.lstatSync(file);if(!before.isFile()||before.isSymbolicLink()||before.size>MAX_REGISTRY_BYTES)return false;
  fd=fs.openSync(file,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW??0));
  const opened=fs.fstatSync(fd);if(!opened.isFile()||opened.size>MAX_REGISTRY_BYTES||opened.dev!==before.dev||opened.ino!==before.ino)return false;
  const buffer=Buffer.alloc(MAX_REGISTRY_BYTES+1);let used=0;
  while(used<buffer.length){const n=fs.readSync(fd,buffer,used,buffer.length-used,null);if(!n)break;used+=n;}
  if(used>MAX_REGISTRY_BYTES)return false;
  const end=fs.fstatSync(fd),after=fs.lstatSync(file);
  const unchanged=stat=>stat.isFile()&&!stat.isSymbolicLink()&&stat.dev===opened.dev&&stat.ino===opened.ino&&stat.size===opened.size&&stat.mtimeMs===opened.mtimeMs&&stat.ctimeMs===opened.ctimeMs;
  if(!plainDirectory(dir)||!unchanged(end)||!unchanged(after))return false;
  const text=new TextDecoder('utf-8',{fatal:true}).decode(buffer.subarray(0,used));if(text.includes('\0'))return false;
  const rows=JSON.parse(text.replace(/^\uFEFF/,''));if(!Array.isArray(rows)||rows.length>MAX_ROWS)return false;
  // Canonical registrations are matched lexically first: never stat other projects.
  const matches=rows.filter(row=>row&&typeof row.projectPath==='string'&&path.isAbsolute(row.projectPath)&&path.resolve(row.projectPath)===cwd);
  if(matches.length!==1)return false;
  const row=matches[0];
  if(typeof row.id!=='string'||!row.id||row.id.length>128||typeof row.name!=='string'||row.name.length>128||typeof row.wikiRoot!=='string'||!row.wikiRoot||typeof row.storageRoot!=='string'||!row.storageRoot)return false;
  return plainDirectory(cwd)&&fs.realpathSync(row.projectPath)===cwd&&plainDirectory(dir)&&unchanged(fs.fstatSync(fd))&&unchanged(fs.lstatSync(file));
 }catch{return false;}
 finally{if(fd!==undefined)fs.closeSync(fd);}
}
/** Public paths only, after a marker or unique canonical central registration. */
export function currentSourceNavigation({cwd=process.cwd(),home=os.homedir(),actualHome=os.homedir(),profileValid=true}={}){
 try{
  const root=fs.realpathSync(cwd),osHome=fs.realpathSync(actualHome);
  if(!plainDirectory(root)||root===path.parse(root).root||root===osHome)return null;
  let selectedHome=null;
  if(profileValid&&home){try{selectedHome=fs.realpathSync(home);if(!plainDirectory(selectedHome))selectedHome=null;}catch{}}
  if(root===selectedHome)return null;
  const recognized=markers.some(marker=>{try{const stat=fs.lstatSync(path.join(root,marker));return !stat.isSymbolicLink()&&(stat.isFile()||marker==='.git'&&stat.isDirectory());}catch{return false;}});
  if(!recognized&&(!selectedHome||!registered(root,selectedHome)))return null;
  // Reject a parent exchanged while checking markers/registration.
  if(!plainDirectory(root)||fs.realpathSync(cwd)!==root)return null;
  return sourceNavigation(root);
 }catch{return null;}
}
