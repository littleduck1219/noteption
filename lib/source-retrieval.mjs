import fs from 'node:fs';
import path from 'node:path';
import { rationaleIntent } from './retrieval-policy.mjs';

export function retrievalRoute(args) {
  const mode = args.mode ?? 'auto';
  if (!['auto', 'code', 'knowledge', 'mixed'].includes(mode)) throw new Error('Mode must be auto, code, knowledge or mixed');
  if (args.scope && !['project','cheatsheet'].includes(args.scope)) throw new Error('Scope must be project or cheatsheet');
  if (args.scope === 'cheatsheet' && (args.file || ['code','mixed'].includes(mode))) throw new Error('Cheatsheet scope cannot search code');
  if (args.file && mode === 'knowledge') throw new Error('File filtering requires code or mixed mode');
  if (mode !== 'auto') return { requested:mode, selected:mode, reason:'explicit override' };
  if (args.scope === 'cheatsheet') return { requested:mode, selected:'knowledge', reason:'explicit cheatsheet scope' };
  if (args.symbol) return { requested:mode, selected:'code', reason:'explicit source symbol' };
  if (args.file) return { requested:mode, selected:'code', reason:'explicit source file' };
  const q=args.query;
  const verificationWithSymbol=/검증|측정|실험|verification|measurement/i.test(q)&&/(?:[a-z][A-Z]|_[a-z])/.test(q);
  const historical=/왜|어째서|근거|채택|결정|이유|배경|이력|당시|기록|개명|이전.*과정|검토.*결과|검증.*기록|why\b|decision|rationale|history/i.test(q)||rationaleIntent(q);
  const writingRules=/(?:작성|분류)\s*규칙|(?:공통|프로젝트)(?:의)?(?:\s*활성)?(?:\s*(?:작성|분류))?\s*규칙|\b(?:writing|classification|(?:common|project)(?:\s+active)?(?:\s+writing)?)\s+rules?\b/i.test(q);
  const history=historical||writingRules||/노하우|치트시트|공식|cheatsheet/i.test(q);
  const causal=/원인|\bcaus(?:e[sd]?|al|ation)\b/i.test(q);
  const schema=/(?:\bjson\b|스키마|\bschema\b)/i.test(q)&&/(?:키|버전|검증|오류|충돌|\bkeys?\b|\bversions?\b|\bvalidation\b|\berrors?\b)/i.test(q);
  const implementation=/함수|구현|코드|심벌|컴파일|source\b|implementation|function\b|defined\b|where.+(?:check|implement)/i.test(q)||schema;
  const symbol=/(?:[A-Za-z_$][\w$]*[a-z][A-Z][\w$]*|[\w-]+\.(?:[cm]?[jt]sx?|rs|py|go|java|swift|toml|json)\b)/.test(q);
  const keepBoth=(causal&&(implementation||symbol))||(verificationWithSymbol&&!implementation);
  return {requested:mode,preferred:schema&&!historical?'code':history||verificationWithSymbol?'knowledge':implementation||symbol?'code':'knowledge',selected:keepBoth?'mixed':history?(implementation?'mixed':'knowledge'):(implementation||symbol?'code':'mixed'),reason:causal&&(implementation||symbol)?'causal question keeps source and recorded knowledge in scope':schema&&!historical?'schema representation cues':writingRules?'writing rule documentation cues':history?'history or rationale cues':implementation||symbol?'implementation or symbol cues':'ambiguous; search both within one budget'};
}
const excluded = new Set(['node_modules','target','dist','build','vendor','coverage','reports','__pycache__']);
const privateName=/(?:secret|credential|private[-_]?key|service[-_]?account)/i;
const extensions = new Set(['.md','.txt','.js','.mjs','.cjs','.jsx','.ts','.tsx','.mts','.cts','.rs','.py','.go','.java','.kt','.kts','.swift','.c','.h','.cpp','.hpp','.cs','.rb','.php','.sh','.sql','.toml','.json','.yaml','.yml','.xml','.gradle','.css','.scss','.html','.vue','.svelte']);
function permitted(relative) {
  const pieces=relative.split(path.sep),name=pieces.at(-1);
  return !pieces.some(p=>p.startsWith('.')||excluded.has(p)||privateName.test(p)) && (extensions.has(path.extname(name).toLowerCase()) || /^(?:Makefile|Dockerfile|README\.md)$/i.test(name));
}
export function sourceDocuments(root,args,readText) {
  const documents=[],warnings=[];let visited=0,bytes=0,truncated=false;
  const warn=e=>{if(warnings.length<3)warnings.push(String(e.message??e));else truncated=true;};
  function file(relative) {
    const target=path.join(root,relative),stat=fs.lstatSync(target);
    if(stat.isSymbolicLink())throw new Error('Symlink source is not allowed');
    if(!stat.isFile()||!permitted(relative))throw new Error('Excluded or unsupported source file');
    if(stat.size>1_048_576){truncated=true;return;}
    if(bytes+stat.size>16*1_048_576){truncated=true;return;}
    const text=readText(target);bytes+=Buffer.byteLength(text);
    documents.push({kind:'code',root,path:target,relative,title:relative,text});
  }
  if(args.file){
    if(typeof args.file!=='string'||!args.file||path.isAbsolute(args.file)||args.file.includes('\\')||args.file.split('/').includes('..'))throw new Error('Invalid source child path');
    const relative=path.normalize(args.file);let current=root;
    for(const part of relative.split(path.sep)){current=path.join(current,part);if(fs.lstatSync(current).isSymbolicLink())throw new Error('Symlink source path is not allowed');}
    if(!current.startsWith(root+path.sep))throw new Error('Source path escapes root');
    file(relative);
  } else {
    function visit(relative='',depth=0){
      if(depth>32){truncated=true;return;}
      const dir=path.join(root,relative);let entries;
      try{entries=fs.readdirSync(dir,{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name));}catch(e){warn(e);return;}
      for(const e of entries){
        if(++visited>5000||bytes>=16*1_048_576){truncated=true;return;}
        if(e.name.startsWith('.')||excluded.has(e.name)||privateName.test(e.name)||e.isSymbolicLink())continue;
        const rel=path.join(relative,e.name);
        if(e.isDirectory())visit(rel,depth+1);
        else if(e.isFile()&&permitted(rel)){try{file(rel);}catch(error){warn(error);}}
        if(visited>5000)return;
      }
    }
    visit();
  }
  return {documents,warnings,truncated};
}

/** Bounded public paths, never file contents or an exhaustive source map. */
export function sourceNavigation(projectPath) {
  if(!projectPath)return null;
  try {
    const root=fs.realpathSync(projectPath);
    if(!fs.statSync(root).isDirectory())return null;
    const directories=[],files=[],queue=[{relative:'',depth:0}];let visited=0,truncated=false;
    // Prefer compact source paths; keep small manifests ahead of very long names.
    const rank=file=>/\.(?:md|txt)$/i.test(file)?2:/^(?:package\.json|Cargo\.toml|pyproject\.toml|go\.mod|pom\.xml|build\.gradle|Makefile|Dockerfile)$/i.test(path.basename(file))?1:0;
    while(queue.length){
      const {relative,depth}=queue.shift(),current=path.join(root,relative);
      // Re-check queued parents: do not follow an entry replaced by a symlink.
      if(fs.lstatSync(current).isSymbolicLink()||fs.realpathSync(current)!==current){truncated=true;continue;}
      if(visited>=256){truncated=true;break;}
      const entries=[];
      try{
        const directory=fs.opendirSync(current,{bufferSize:32});
        try{
          while(visited<256){const entry=directory.readSync();if(!entry)break;visited++;entries.push(entry);}
          if(visited>=256)truncated=true;
        }finally{directory.closeSync();}
        entries.sort((a,b)=>a.name.localeCompare(b.name));
      }catch{truncated=true;continue;}
      for(const entry of entries){
        if(entry.isSymbolicLink()||entry.name.startsWith('.')||excluded.has(entry.name)||privateName.test(entry.name))continue;
        const child=path.join(relative,entry.name),publicPath=child.split(path.sep).join('/');
        if(entry.isDirectory()){
          if(directories.length>=12){truncated=true;continue;}
          directories.push(publicPath);
          if(depth+1<2)queue.push({relative:child,depth:depth+1});
        }else if(entry.isFile()&&permitted(child)){
          files.push(publicPath);
          files.sort((a,b)=>(Buffer.byteLength(a)+rank(a)*32)-(Buffer.byteLength(b)+rank(b)*32)||a.localeCompare(b));
          if(files.length>6){files.pop();truncated=true;}
        }
      }
    }
    const value={root,directories,files,depth:2,truncated};
    // Keep a small mix of directories and file paths where the shared cap permits.
    while((directories.length||files.length)&&Buffer.byteLength(JSON.stringify(value))>384){
      if(files.length>2)files.pop();
      else if(directories.length>1)directories.pop();
      else if(files.length>1)files.pop();
      else if(directories.length)directories.pop();
      else files.pop();
      value.truncated=true;
    }
    return directories.length||files.length?value:null;
  }catch{return null;}
}

/** Metadata-only unread paths; indexedFiles does not certify readable source bodies. */
export function sourcePathMap(projectPath,{maxBytes=1536}={}) {
  if(!Number.isInteger(maxBytes)||maxBytes<384||maxBytes>1536)throw new Error('Source map budget must be 384..1536 bytes');
  try {
    const root=fs.realpathSync(projectPath),directories=new Map(),documents=[];
    const stamp=stat=>[stat.dev,stat.ino,stat.mode,stat.size,stat.mtimeNs,stat.ctimeNs].join(':');
    function directory(relative,expected) {
      const current=path.join(root,relative),stat=fs.lstatSync(current,{bigint:true});
      if(stat.isSymbolicLink()||!stat.isDirectory()||fs.realpathSync(current)!==current)throw new Error('Source directory changed');
      const value=stamp(stat);
      if(expected!==undefined&&value!==expected)throw new Error('Source directory changed');
      return value;
    }
    directories.set('',directory(''));
    const queue=[{relative:'',depth:0}];let visited=0,truncated=false;
    while(queue.length&&visited<5000) {
      const {relative,depth}=queue.shift(),current=path.join(root,relative),before=directories.get(relative);
      directory(relative,before);
      const entries=[],handle=fs.opendirSync(current,{bufferSize:32});
      try {
        directory(relative,before);
        while(visited<5000){const entry=handle.readSync();if(!entry)break;visited++;entries.push(entry);}
        if(visited===5000)truncated=true;
      } finally {handle.closeSync();}
      directory(relative,before);
      entries.sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0);
      for(const entry of entries) {
        if(entry.isSymbolicLink()||entry.name.startsWith('.')||excluded.has(entry.name)||privateName.test(entry.name))continue;
        const child=path.join(relative,entry.name),target=path.join(root,child);
        const stat=fs.lstatSync(target);
        if(stat.isSymbolicLink())continue;
        if(stat.isDirectory()) {
          if(depth===32){truncated=true;continue;}
          directories.set(child,directory(child));queue.push({relative:child,depth:depth+1});
        } else if(stat.isFile()&&permitted(child)) {
          if(stat.size>1048576){truncated=true;continue;}
          documents.push({kind:'code',root,relative:child.split(path.sep).join('/'),path:target});
        }
      }
    }
    if(queue.length)truncated=true;
    for(const doc of documents){const stat=fs.lstatSync(doc.path);if(stat.isSymbolicLink()||!stat.isFile()||stat.size>1048576)return null;}
    // Detect persistent parent/root changes, including directories scanned earlier.
    for(const [relative,before]of directories)directory(relative,before);
    if(fs.realpathSync(projectPath)!==root)return null;
    const compare=(a,b)=>a<b?-1:a>b?1:0,groups=new Map();
    for(const doc of documents){const key=path.posix.dirname(doc.relative);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(doc);}
    const ordered=[...groups].sort(([a],[b])=>compare(a,b)).map(([,docs])=>docs.sort((a,b)=>compare(a.relative,b.relative)));
    const selected=[];let sourceProjectMapValue=null;
    // Give each directory a turn before filling one folder's remaining paths.
    for(let round=0;ordered.some(group=>round<group.length);round++)for(const group of ordered){
      if(round>=group.length||selected.length===64)continue;
      const trial=[...selected,group[round]],value=sourceProjectMap({documents:trial,truncated},{maxBytes});
      if(!value||value.listedFiles!==trial.length)continue;
      value.indexedFiles=documents.length;value.truncated=truncated||trial.length<documents.length;
      if(Buffer.byteLength(JSON.stringify(value))>maxBytes)continue;
      selected.push(group[round]);sourceProjectMapValue=value;
    }
    return sourceProjectMapValue?{root,sourceProjectMap:sourceProjectMapValue}:null;
  } catch {return null;}
}

/** Unread file locations from an already scoped index; no relevance or evidence claim.
 * The source scanner owns filesystem/symlink eligibility. These guards recheck
 * index shape and permitted names without reading paths or file contents.
 */
export function sourceProjectMap(index,{maxBytes=1536}={}) {
  if(!Number.isInteger(maxBytes)||maxBytes<384||maxBytes>1536)throw new Error('Source map budget must be 384..1536 bytes');
  if(!Array.isArray(index?.documents)||!index.documents.length||index.documents.length>5000)return null;
  const paths=new Set();let root;
  for(const doc of index.documents){
    if(doc?.kind!=='code'||typeof doc.root!=='string'||!path.isAbsolute(doc.root)||path.normalize(doc.root)!==doc.root||
       typeof doc.relative!=='string'||!doc.relative||/[\\\0\r\n]/.test(doc.relative)||path.isAbsolute(doc.relative)||
       doc.relative.split('/').some(part=>!part||part==='.'||part==='..')||!permitted(doc.relative)||
       doc.path!==path.join(doc.root,doc.relative)||doc.symlink===true||doc.symbolicLink===true||
       (root!==undefined&&root!==doc.root)||paths.has(doc.relative))return null;
    root=doc.root;paths.add(doc.relative);
  }
  const compare=(a,b)=>a<b?-1:a>b?1:0;
  const ordered=[...paths].sort((a,b)=>Number(/\.(?:md|txt)$/i.test(a))-Number(/\.(?:md|txt)$/i.test(b))||compare(a,b));
  const partial=!!index.truncated||!!index.warnings?.length,selected=[];
  function value(files){
    const groups=new Map();
    for(const file of files){const directory=path.posix.dirname(file);if(!groups.has(directory))groups.set(directory,[]);groups.get(directory).push(path.posix.basename(file));}
    return {rootId:'source',ranked:false,evidence:false,directories:[...groups].sort(([a],[b])=>compare(a,b)).map(([directory,names])=>({path:directory,files:names.sort(compare)})),listedFiles:files.length,indexedFiles:paths.size,truncated:partial||files.length<paths.size};
  }
  for(const file of ordered){
    if(selected.length===64)break;
    const trial=[...selected,file];
    if(Buffer.byteLength(JSON.stringify(value(trial)))<=maxBytes)selected.push(file);
  }
  return selected.length?value(selected):null;
}
