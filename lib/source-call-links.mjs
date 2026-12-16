import path from 'node:path';
import { createHash } from 'node:crypto';
import { codeCallSites, codeDeclarationSites } from './code-context.mjs';

const excluded=new Set(['node_modules','target','dist','build','vendor','coverage','reports','__pycache__']);
const extensions=new Set('.md .txt .js .mjs .cjs .jsx .ts .tsx .mts .cts .rs .py .go .java .kt .kts .swift .c .h .cpp .hpp .cs .rb .php .sh .sql .toml .json .yaml .yml .xml .gradle .css .scss .html .vue .svelte'.split(' '));
function valid(doc){
  if(doc?.kind!=='code'||typeof doc.text!=='string'||typeof doc.root!=='string'||!path.isAbsolute(doc.root)||path.normalize(doc.root)!==doc.root||/[\0\r\n]/.test(doc.root)||typeof doc.relative!=='string'||!doc.relative||/[\\\0\r\n]/.test(doc.relative)||path.isAbsolute(doc.relative)||doc.symlink===true||doc.symbolicLink===true)return false;
  if(doc.relative.split('/').some(p=>!p||p==='.'||p==='..'||p.startsWith('.')||excluded.has(p)||/secret|credential|private[-_]?key|service[-_]?account/i.test(p)))return false;
  if(!extensions.has(path.extname(doc.relative).toLowerCase())&&!/^(?:Makefile|Dockerfile)$/i.test(path.basename(doc.relative)))return false;
  return doc.path===path.join(doc.root,doc.relative)&&typeof doc.hash==='string'&&/^[a-f0-9]{64}$/.test(doc.hash)&&createHash('sha256').update(doc.text).digest('hex')===doc.hash;
}
const row=(text,offset)=>text.slice(0,offset).split('\n').length;

/** Bounded unread syntax candidates from the caller's scoped source index.
 * Only top-level declarations participate: unique same-file sites precede
 * same-language-family index sites. Nested declarations remain unsupported.
 * Exact names/sites do not resolve bindings, imports, types, shadowing or parser
 * coverage. The caller must recheck paths, hashes and project registration.
 * Optional diagnostics retain local discovery-cap omissions, not coverage proof.
 * No filesystem I/O, source evaluation, target bodies or semantic coverage claim.
 */
export function sourceCallLinks(sourceIndex,focusChunks,{diagnostics=false}={}){
  if(typeof diagnostics!=='boolean')throw new Error('diagnostics must be a boolean');
  if(!Array.isArray(sourceIndex?.documents)||!sourceIndex.documents.length||sourceIndex.documents.length>5000||!Array.isArray(focusChunks)||!focusChunks.length||focusChunks.length>8)return null;
  const documents=[],byPath=new Map();let root;
  for(const doc of sourceIndex.documents){
    if(!valid(doc)||(root!==undefined&&doc.root!==root))return null;
    root=doc.root;
    const previous=byPath.get(doc.path);
    if(previous){if(previous.hash!==doc.hash||previous.text!==doc.text)return null;continue;}
    byPath.set(doc.path,doc);documents.push(doc);
  }
  const focuses=[];
  for(const chunk of focusChunks){
    const doc=chunk?.doc,indexed=byPath.get(doc?.path);
    if(!indexed||!valid(doc)||doc.hash!==indexed.hash||doc.text!==indexed.text||doc.root!==root||!Number.isInteger(chunk.from)||!Number.isInteger(chunk.to)||chunk.from<0||chunk.to<=chunk.from||chunk.to>doc.text.length||chunk.text!==doc.text.slice(chunk.from,chunk.to))return null;
    focuses.push({doc:indexed,from:chunk.from,to:chunk.to});
  }
  const calls=new Map();let discoveryTruncated=false;
  for(let f=0;f<focuses.length;f++){
    const focus=focuses[f],callSites=codeCallSites(focus.doc,{from:focus.from,to:focus.to,maxCalls:32});
    const moreSites=diagnostics&&callSites.length===32&&codeCallSites(focus.doc,{from:callSites.at(-1).from+1,to:focus.to,maxCalls:1}).length>0;
    if(moreSites)discoveryTruncated=true;
    for(let i=0;i<callSites.length;i++){
      const site=callSites[i],sites=calls.get(site.name)??[];sites.push({doc:focus.doc,site});calls.set(site.name,sites);
      if(calls.size===12){
        if(diagnostics&&(i+1<callSites.length||moreSites||focuses.slice(f+1).some(next=>codeCallSites(next.doc,{from:next.from,to:next.to,maxCalls:1}).length)))discoveryTruncated=true;
        break;
      }
    }
    if(calls.size===12)break;
  }
  if(!calls.size)return null;
  const definitions=new Map();
  const family=doc=>/\.rs$/i.test(doc.relative)?'rust':/\.(?:[cm]?[jt]sx?)$/i.test(doc.relative)?'javascript':null;
  for(const doc of documents){
    for(const site of codeDeclarationSites(doc,[...calls.keys()],{topLevelOnly:true})){
      if(site.owner!==null)continue;
      const found=definitions.get(site.name)??new Map();
      found.set(JSON.stringify([doc.path,site.from,site.to]),{doc,site});definitions.set(site.name,found);
    }
  }
  const candidates=[];
  for(const [symbol,callSites]of calls){
    const sites=[...(definitions.get(symbol)?.values()??[])];
    for(const call of callSites){
      const compatible=sites.filter(target=>family(target.doc)===family(call.doc));
      const local=compatible.filter(target=>target.doc.path===call.doc.path);
      const pool=local.length?local:compatible;
      if(pool.length!==1)continue;
      const target=pool[0];
      if(!target.site.callable||(call.doc.path===target.doc.path&&call.site.from>=target.site.from&&call.site.to<=target.site.to))continue;
      candidates.push({symbol,call,target});
    }
  }
  candidates.sort((a,b)=>Number(a.call.doc.path===a.target.doc.path)-Number(b.call.doc.path===b.target.doc.path));
  const output={rootId:'source',ranked:false,evidence:false,binding:'unresolved-syntax-candidates',indexPartial:!!sourceIndex.truncated||!!sourceIndex.warnings?.length,...(diagnostics?{discoveryTruncated}:{}),links:[]},seen=new Set();
  for(const {symbol,call,target}of candidates){
    const key=JSON.stringify([target.doc.path,target.site.from,target.site.to]);if(seen.has(key))continue;
    if(output.links.length===4){discoveryTruncated=true;continue;}
    const link={symbol,from:{file:call.doc.relative,start:row(call.doc.text,call.site.from),end:row(call.doc.text,call.site.to-1)},to:{file:target.doc.relative,start:row(target.doc.text,target.site.from),end:row(target.doc.text,target.site.to-1),hash:target.doc.hash}};
    output.links.push(link);
    if(Buffer.byteLength(JSON.stringify(output))>1024){output.links.pop();if(diagnostics)discoveryTruncated=true;continue;}
    seen.add(key);if(!diagnostics&&output.links.length===4)break;
  }
  if(diagnostics)output.discoveryTruncated=discoveryTruncated;
  return output.links.length||(diagnostics&&discoveryTruncated)?output:null;
}
