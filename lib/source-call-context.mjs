import path from 'node:path';
import {createHash} from 'node:crypto';
import {codeDeclarationSites,codeReferenceSites,codeTopLevelScalarSite} from './code-context.mjs';
import {sourceCallLinks} from './source-call-links.mjs';

const excluded=new Set(['node_modules','target','dist','build','vendor','coverage','reports','__pycache__']);
const extensions=new Set('.md .txt .js .mjs .cjs .jsx .ts .tsx .mts .cts .rs .py .go .java .kt .kts .swift .c .h .cpp .hpp .cs .rb .php .sh .sql .toml .json .yaml .yml .xml .gradle .css .scss .html .vue .svelte'.split(' '));
const row=(text,offset)=>text.slice(0,offset).split('\n').length;
const key=chunk=>JSON.stringify([chunk.doc.path,chunk.doc.hash,chunk.from,chunk.to]);
function valid(doc){
 if(doc?.kind!=='code'||typeof doc.text!=='string'||typeof doc.root!=='string'||!path.isAbsolute(doc.root)||path.normalize(doc.root)!==doc.root||/[\x00-\x1f\x7f]/.test(doc.root)||typeof doc.relative!=='string'||!doc.relative||path.isAbsolute(doc.relative)||/[\\\x00-\x1f\x7f]/.test(doc.relative)||doc.symlink===true||doc.symbolicLink===true)return false;
 if(doc.relative.split('/').some(part=>!part||part==='.'||part==='..'||part.startsWith('.')||excluded.has(part)||/secret|credential|private[-_]?key|service[-_]?account/i.test(part)))return false;
 if(!extensions.has(path.extname(doc.relative).toLowerCase())&&!/^(?:Makefile|Dockerfile)$/i.test(path.basename(doc.relative)))return false;
 return doc.path===path.join(doc.root,doc.relative)&&Buffer.byteLength(doc.text)<=1048576&&typeof doc.hash==='string'&&/^[a-f0-9]{64}$/.test(doc.hash)&&createHash('sha256').update(doc.text).digest('hex')===doc.hash;
}
function selectedIndex(index,focus){
 if(!Array.isArray(index?.documents)||!index.documents.length||index.documents.length>5000||!Array.isArray(focus)||!focus.length||focus.length>8)return null;
 const documents=[],byPath=new Map();let root,bytes=0;
 for(const doc of index.documents){
  if(!valid(doc)||(root!==undefined&&doc.root!==root))return null;
  root=doc.root;bytes+=Buffer.byteLength(doc.text);if(bytes>16*1048576)return null;
  const previous=byPath.get(doc.path);if(previous){if(previous.hash!==doc.hash||previous.text!==doc.text)return null;continue;}
  byPath.set(doc.path,doc);documents.push(doc);
 }
 const chunks=[];
 for(const c of focus){
  const indexed=byPath.get(c?.doc?.path);
  if(!indexed||!valid(c.doc)||c.doc.root!==root||c.doc.hash!==indexed.hash||c.doc.text!==indexed.text||!Number.isInteger(c.from)||!Number.isInteger(c.to)||c.from<0||c.to<=c.from||c.to>indexed.text.length||c.text!==indexed.text.slice(c.from,c.to))return null;
  chunks.push({doc:indexed,from:c.from,to:c.to,text:c.text});
 }
 return {documents,byPath,focus:chunks};
}
function original(doc,site){
 return {doc,from:site.from,to:site.to,text:doc.text.slice(site.from,site.to),start:row(doc.text,site.from),end:row(doc.text,site.to-1),heading:site.name};
}

/** Bounded original declarations along unresolved syntax links; never verified bindings.
 * No filesystem reads or source evaluation. Scalar declarations remain raw text,
 * not evaluated constants. Local truncation is not parser/graph completeness.
 * The caller must revalidate admitted paths, hashes and registration before use.
 */
export function sourceCallContext(index,focusChunks){
 const selected=selectedIndex(index,focusChunks);if(!selected)return null;
 const scoped={...index,documents:selected.documents};
 const output={ranked:false,lexicalMatch:false,binding:'unresolved-syntax-candidates',indexPartial:!!index.truncated||!!index.warnings?.length,truncated:false,chunks:[]};
 const seen=new Set(),emitted=new Set();let bytes=0,scalars=0;
 function focusCoverage(chunk){
  const ranges=selected.focus.filter(f=>f.doc.path===chunk.doc.path&&chunk.from<f.to&&chunk.to>f.from).sort((a,b)=>a.from-b.from);
  let covered=chunk.from;
  for(const range of ranges){if(range.from>covered)break;covered=Math.max(covered,range.to);}
  return {overlaps:ranges.length>0,complete:covered>=chunk.to};
 }
 function visit(chunk){
  const id=key(chunk);if(seen.has(id))return false;
  if(seen.size>=8){output.truncated=true;return false;}
  seen.add(id);return true;
 }
 function emit(chunk,scalar=false){
  const id=key(chunk);if(emitted.has(id))return;
  const coverage=focusCoverage(chunk);
  if(coverage.overlaps){if(!coverage.complete)output.truncated=true;return;}
  const size=Buffer.byteLength(chunk.text);
  if(size>1536||bytes+size>4096||output.chunks.length>=6||(scalar&&scalars>=2)){output.truncated=true;return;}
  emitted.add(id);output.chunks.push(chunk);bytes+=size;if(scalar)scalars++;
 }
 function references(chunk){
  const refs=codeReferenceSites(chunk.doc,{from:chunk.from,to:chunk.to,maxReferences:33});
  if(refs.length>32)output.truncated=true;
  const names=[...new Set(refs.slice(0,32).map(site=>site.name))];
  if(!names.length)return;
  const declarations=codeDeclarationSites(chunk.doc,names);
  for(const name of names){
   const matches=declarations.filter(site=>site.name===name);
   if(matches.length!==1||matches[0].owner!==null||matches[0].callable)continue;
   const site=codeTopLevelScalarSite(chunk.doc,name);
   if(!site){output.truncated=true;continue;}
   const target=original(chunk.doc,site);if(visit(target))emit(target,true);
  }
 }
 const queue=selected.focus.map(chunk=>({chunk,depth:0,referencesDone:false}));
 for(let cursor=0;cursor<queue.length;cursor++){
  const {chunk,depth,referencesDone}=queue[cursor];if(!referencesDone)references(chunk);
  const navigation=sourceCallLinks(scoped,[chunk],{diagnostics:true});if(!navigation)continue;
  output.truncated ||= navigation.discoveryTruncated===true;
  for(const link of navigation.links){
   const doc=selected.byPath.get(path.join(selected.documents[0].root,link.to.file));if(!doc||doc.hash!==link.to.hash)continue;
   const caller=selected.byPath.get(path.join(selected.documents[0].root,link.from.file));
   const local=caller?codeDeclarationSites(caller,[link.symbol]):[];
   if(local.length>1||local.some(site=>site.owner!==null))continue;
   const matches=codeDeclarationSites(doc,[link.symbol]);
   if(matches.length!==1||matches[0].owner!==null||!matches[0].callable||row(doc.text,matches[0].from)!==link.to.start||row(doc.text,matches[0].to-1)!==link.to.end)continue;
   const target=original(doc,matches[0]);if(seen.has(key(target)))continue;
   if(depth>=2){output.truncated=true;continue;}
   if(!visit(target))continue;
   emit(target);references(target);
   queue.push({chunk:target,depth:depth+1,referencesDone:true});
  }
 }
 return output.chunks.length||output.truncated?output:null;
}
