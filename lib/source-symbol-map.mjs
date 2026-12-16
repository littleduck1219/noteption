import path from 'node:path';
import {createHash} from 'node:crypto';
import {codeCallableSites} from './code-context.mjs';

const excluded=new Set(['node_modules','target','dist','build','vendor','coverage','reports','__pycache__']);
const extensions=new Set('.md .txt .js .mjs .cjs .jsx .ts .tsx .mts .cts .rs .py .go .java .kt .kts .swift .c .h .cpp .hpp .cs .rb .php .sh .sql .toml .json .yaml .yml .xml .gradle .css .scss .html .vue .svelte'.split(' '));
function valid(doc){
 if(doc?.kind!=='code'||typeof doc.text!=='string'||typeof doc.root!=='string'||!path.isAbsolute(doc.root)||path.normalize(doc.root)!==doc.root||/[\x00-\x1f\x7f]/.test(doc.root)||typeof doc.relative!=='string'||!doc.relative||path.isAbsolute(doc.relative)||/[\\\x00-\x1f\x7f]/.test(doc.relative)||doc.symlink===true||doc.symbolicLink===true)return false;
 if(doc.relative.split('/').some(part=>!part||part==='.'||part==='..'||part.startsWith('.')||excluded.has(part)||/secret|credential|private[-_]?key|service[-_]?account/i.test(part)))return false;
 if(!extensions.has(path.extname(doc.relative).toLowerCase())&&!/^(?:Makefile|Dockerfile)$/i.test(path.basename(doc.relative)))return false;
 return doc.path===path.join(doc.root,doc.relative)&&typeof doc.hash==='string'&&/^[a-f0-9]{64}$/.test(doc.hash)&&createHash('sha256').update(doc.text).digest('hex')===doc.hash;
}
const row=(text,offset)=>text.slice(0,offset).split('\n').length;

/** Unread syntax declarations, never evidence, semantic relevance or resolved bindings.
 * indexedFiles counts only documents with found callable sites, not parser coverage.
 * Caller owns filesystem eligibility and must recheck source snapshots before use.
 */
export function sourceSymbolMap(index,{maxBytes=1536}={}){
 if(!Number.isInteger(maxBytes)||maxBytes<384||maxBytes>1536)throw new Error('Source symbol map budget must be 384..1536 bytes');
 if(!Array.isArray(index?.documents)||!index.documents.length||index.documents.length>5000)return null;
 const documents=[],paths=new Set();let root;
 for(const doc of index.documents){
  if(!valid(doc)||(root!==undefined&&root!==doc.root)||paths.has(doc.path))return null;
  root=doc.root;paths.add(doc.path);documents.push(doc);
 }
 const groups=documents.sort((a,b)=>a.relative<b.relative?-1:a.relative>b.relative?1:0).flatMap(doc=>{
  const sites=codeCallableSites(doc,{maxSites:3});
  if(!sites.length)return [];
  return [{file:doc.relative,symbols:sites.slice(0,2).map(site=>({name:site.name,start:row(doc.text,site.from),end:row(doc.text,site.to-1)})),omitted:sites.length>2}];
 });
 if(!groups.length)return null;
 const files=[];
 const value=items=>({rootId:'source',ranked:false,evidence:false,binding:'syntax-declarations',indexedFiles:groups.length,listedFiles:items.length,truncated:false,files:items});
 const fits=items=>Buffer.byteLength(JSON.stringify(value(items)))<=maxBytes;
 // Visit files before adding second declarations so one file cannot consume the map.
 for(const group of groups){
  if(files.length===16)break;
  const first={file:group.file,symbols:[group.symbols[0]]};
  if(fits([...files,first]))files.push(first);
 }
 if(!files.length)return null;
 for(const file of files){
  const group=groups.find(group=>group.file===file.file);
  if(group.symbols.length<2)continue;
  const expanded=files.map(item=>item===file?{file:file.file,symbols:group.symbols}:item);
  if(fits(expanded))file.symbols=group.symbols;
 }
 const output=value(files);
 output.truncated=!!index.truncated||!!index.warnings?.length||files.length<groups.length||groups.some(group=>group.omitted||files.find(file=>file.file===group.file)?.symbols.length!==group.symbols.length);
 return output;
}

/** One-file unread callable locations. Unverified parser coverage; no absence claim.
 * A false truncated flag means only that no local count/byte omission was found.
 * Caller must recheck filesystem eligibility and snapshot identity before use.
 */
export function sourceFileSymbols(doc,{maxBytes=3000}={}){
 if(!Number.isInteger(maxBytes)||maxBytes<384||maxBytes>24000)throw new Error('Source file symbols budget must be 384..24000 bytes');
 if(!valid(doc))return null;
 const sites=codeCallableSites(doc,{maxSites:65,includeNested:true});
 const output={rootId:'source',ranked:false,evidence:false,binding:'syntax-declarations',file:doc.relative,hash:doc.hash,coverage:'unverified',symbols:[],truncated:sites.length>64};
 // Reserve the longer false spelling so a later flag change cannot overflow.
 const fits=()=>Buffer.byteLength(JSON.stringify({...output,truncated:false}))<=maxBytes;
 if(!fits())return null;
 for(const site of sites.slice(0,64)){
  output.symbols.push({name:site.name,start:row(doc.text,site.from),end:row(doc.text,site.to-1),public:site.public,owner:site.owner});
  if(!fits()){output.symbols.pop();output.truncated=true;}
 }
 return output;
}
