import path from 'node:path';
import {createHash} from 'node:crypto';
import {sourceFileSymbols} from './source-symbol-map.mjs';
export const SOURCE_NAVIGATION_SCHEMA_VERSION=1;
export const SOURCE_NAVIGATION_PARSER_VERSION='typescript-lezer-rust-callables-v1';
const MAX=16*1048576;
const excluded=new Set(['node_modules','target','dist','build','vendor','coverage','reports','__pycache__']);
const extensions=new Set('.md .txt .js .mjs .cjs .jsx .ts .tsx .mts .cts .rs .py .go .java .kt .kts .swift .c .h .cpp .hpp .cs .rb .php .sh .sql .toml .json .yaml .yml .xml .gradle .css .scss .html .vue .svelte'.split(' '));
const fail=()=>{throw new Error('Invalid source navigation index');};
const string=(s,n=4096)=>typeof s==='string'&&s.length>0&&s.length<=n&&!/[\x00-\x1f\x7f]/.test(s);
const absolute=s=>string(s)&&path.isAbsolute(s)&&path.normalize(s)===s;
function keys(o,expected){if(!o||Object.getPrototypeOf(o)!==Object.prototype||Object.getOwnPropertySymbols(o).length||Object.getOwnPropertyNames(o).sort().join('|')!==[...expected].sort().join('|'))fail();for(const k of expected)if(!Object.getOwnPropertyDescriptor(o,k)?.hasOwnProperty('value'))fail();}
function identityCheck(x){keys(x,['sourceRoot','projectId','wikiRoot','storageRoot']);if(!absolute(x.sourceRoot)||!absolute(x.wikiRoot)||!absolute(x.storageRoot)||!string(x.projectId,256))fail();}
function filePath(s){if(!string(s)||s.includes('\\')||path.isAbsolute(s)||s.split('/').some(p=>!p||p==='.'||p==='..'||p.startsWith('.')||excluded.has(p)||/secret|credential|private[-_]?key|service[-_]?account/i.test(p))||(!extensions.has(path.extname(s).toLowerCase())&&!/^(Makefile|Dockerfile)$/i.test(path.basename(s))))fail();}
const number=n=>Number.isSafeInteger(n)&&n>=1&&n<=1048577;
function array(a,max){if(!Array.isArray(a)||Object.getPrototypeOf(a)!==Array.prototype||a.length>max||Reflect.ownKeys(a).length!==a.length+1)fail();for(let i=0;i<a.length;i++)if(!Object.getOwnPropertyDescriptor(a,String(i))?.hasOwnProperty('value'))fail();}
/** Strict body-free snapshot metadata. Caller validates canonical filesystem ownership. */
export function validateSourceNavigationIndex(value,identity){
 identityCheck(identity);
 if(typeof value==='string'){if(Buffer.byteLength(value)>MAX)fail();try{value=JSON.parse(value);}catch{fail();}}
 keys(value,['version','parserVersion','identity','files','truncated']);identityCheck(value.identity);
 if(Object.keys(identity).some(k=>value.identity[k]!==identity[k])||value.version!==1||value.parserVersion!==SOURCE_NAVIGATION_PARSER_VERSION||typeof value.truncated!=='boolean')fail();
 array(value.files,5000);const seen=new Set();
 for(const f of value.files){keys(f,['file','hash','symbols','partial','truncated','reason']);filePath(f.file);if(seen.has(f.file)||typeof f.hash!=='string'||!(/^[a-f0-9]{64}$/.test(f.hash))||f.partial!==true||typeof f.truncated!=='boolean'||!['syntax-partial','unsupported-parser','no-callable-sites-or-unsupported'].includes(f.reason))fail();seen.add(f.file);array(f.symbols,64);if(f.reason!=='syntax-partial'&&f.symbols.length)fail();
 for(const s of f.symbols){keys(s,['name','start','end','public','owner']);if(!string(s.name,128)||!/^[$A-Z_a-z][\w$]*$/.test(s.name)||!number(s.start)||!number(s.end)||s.end<s.start||typeof s.public!=='boolean'||!(s.owner===null||string(s.owner,256)))fail();}
 if(Buffer.byteLength(JSON.stringify(f.symbols))>24000)fail();
 }
 if(Buffer.byteLength(JSON.stringify(value))>MAX)fail();return JSON.parse(JSON.stringify(value));
}
export function buildSourceNavigationIndex(scoped,identity){
 identityCheck(identity);if(!scoped||!Array.isArray(scoped.documents)||typeof scoped.truncated!=='boolean'||!Array.isArray(scoped.warnings))fail();array(scoped.documents,5000);
 const files=[],seen=new Set();let bytes=0;
 for(const doc of scoped.documents){filePath(doc?.relative);if(doc.kind!=='code'||doc.root!==identity.sourceRoot||doc.path!==path.join(identity.sourceRoot,doc.relative)||doc.symlink===true||doc.symbolicLink===true||typeof doc.text!=='string'||typeof doc.hash!=='string'||createHash('sha256').update(doc.text).digest('hex')!==doc.hash||seen.has(doc.relative))fail();seen.add(doc.relative);const size=Buffer.byteLength(doc.text);bytes+=size;if(size>1048576||bytes>MAX)fail();
 const mapped=sourceFileSymbols(doc,{maxBytes:24000});if(!mapped)fail();
 const supported=/\.(?:[cm]?[jt]sx?|rs)$/i.test(doc.relative),ok=supported&&mapped.symbols.length>0;
 files.push({file:doc.relative,hash:doc.hash,symbols:ok?mapped.symbols:[],partial:true,truncated:mapped.truncated,reason:!supported?'unsupported-parser':!ok?'no-callable-sites-or-unsupported':'syntax-partial'});
 }
 files.sort((a,b)=>a.file<b.file?-1:a.file>b.file?1:0);
 return validateSourceNavigationIndex({version:1,parserVersion:SOURCE_NAVIGATION_PARSER_VERSION,identity:{...identity},files,truncated:scoped.truncated||scoped.warnings.length>0||files.some(f=>f.truncated)},identity);
}
const tokens=s=>{
 const normalized=s.normalize('NFKC');
 const parts=normalized.replace(/([A-Z]+)([A-Z][a-z])/g,'$1 $2').replace(/([a-z0-9])([A-Z])/g,'$1 $2').replace(/_/g,' ').replace(/([\p{L}$])(\d)/gu,'$1 $2');
 return [...new Set([normalized,parts].flatMap(text=>text.toLowerCase().match(/[\p{L}\p{N}_$]+/gu)??[]))];
};
/** Deterministic lexical locations only; no body reads or freshness certification. */
export function lookupSourceNavigation(index,{query,maxBytes=12000}={}){
 if(!Number.isInteger(maxBytes)||maxBytes<384||maxBytes>12000||typeof query!=='string'||query.length>4096||/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(query))throw new Error('Invalid navigation lookup options');
 const checked=validateSourceNavigationIndex(index,Object.getOwnPropertyDescriptor(index??{},'identity')?.value),wanted=[...new Set(tokens(query))];
 const score=s=>{const ts=new Set(tokens(s));return wanted.filter(t=>ts.has(t)).length;};
 const candidates=checked.files.map(f=>({f,score:score(f.file)+Math.max(0,...f.symbols.map(s=>score(s.name+' '+(s.owner??''))))})).filter(x=>wanted.length===0||x.score>0).sort((a,b)=>b.score-a.score||(a.f.file<b.f.file?-1:a.f.file>b.f.file?1:0));
 const out={rootId:'source',ranked:true,ranking:'lexical-navigation',evidence:false,answerVerified:false,coverage:'unverified',snapshot:true,truncated:checked.truncated,files:[]};let count=0;
 const fits=()=>Buffer.byteLength(JSON.stringify({...out,truncated:false}))<=maxBytes;
 for(const {f} of candidates){if(out.files.length>=16){out.truncated=true;break;}const entry={...f,symbols:[]};out.files.push(entry);if(!fits()){out.files.pop();out.truncated=true;continue;}

 }
 const ordered=out.files.map(entry=>checked.files.find(f=>f.file===entry.file).symbols.map((symbol,i)=>({symbol,i,score:score(symbol.name+' '+(symbol.owner??''))})).sort((a,b)=>b.score-a.score||a.i-b.i));
 // A focused declaration match omits unrelated locations; path-only discovery stays unchanged.
 const hasDeclarationMatch=ordered.some(symbols=>symbols.some(item=>item.score>0));
 for(const matching of hasDeclarationMatch?[true]:[true,false]){
  const queues=ordered.map(symbols=>symbols.filter(item=>(item.score>0)===matching).map(item=>item.symbol));
  for(let round=0;round<64;round++)for(let i=0;i<out.files.length;i++){
   const symbol=queues[i][round];if(!symbol)continue;
   if(count>=64){out.truncated=true;continue;}
   out.files[i].symbols.push(symbol);
   if(!fits()){out.files[i].symbols.pop();out.truncated=true;}else count++;
  }
 }
 for(let i=0;i<out.files.length;i++)if(out.files[i].symbols.length<ordered[i].length)out.truncated=true;
 if(out.files.length<candidates.length)out.truncated=true;return out;
}
