import english from './messages.mjs';
export const LOCALE_KEY = 'noteption.locale';
export function readLocale(storage) {
 try { const value=storage.getItem(LOCALE_KEY); return value==='ko'?'ko':'en'; } catch { return 'en'; }
}
let locale=readLocale(typeof localStorage==='undefined'?null:localStorage);
const listeners=new Set();
export const getLocale=()=>locale;
export function subscribeLocale(listener){listeners.add(listener);return()=>listeners.delete(listener);}
export function setLocale(next,storage=typeof localStorage==='undefined'?null:localStorage){
 if(next!=='en'&&next!=='ko')throw new Error('Unsupported language');
 let saved=true;try{storage?.setItem(LOCALE_KEY,next);if(!storage)saved=false;}catch{saved=false;}
 locale=next;
 if(typeof document!=='undefined'){document.documentElement.lang=next;document.documentElement.dataset.locale=next;}
 listeners.forEach(listener=>listener());return saved;
}
if(typeof document!=='undefined'){document.documentElement.lang=locale;document.documentElement.dataset.locale=locale;}
/** Call only on app-owned messages, never document content, names or paths. */
export function t(source,...values){
 const singular = {'{0}개 문서':'{0} document','{0}개 프로젝트':'{0} project','위키 문서 {0}개 누락':'{0} wiki document missing','적용 계획 · 실제 기록 {0}개':'Apply plan · {0} file written'};
 const template=locale==='en'?((Number(values[0])===1?singular[source]:undefined)??english[source]??source):source;
 return template.replace(/\{(\d+)\}/g,(_,index)=>String(values[Number(index)]??`{${index}}`));
}
const escaped=value=>value.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
const patterns=Object.keys(english).filter(key=>/\{\d+\}/.test(key)).map(key=>({key,regex:new RegExp('^'+key.split(/\{\d+\}/).map(escaped).join('([\\s\\S]*?)')+'$')}));
export function message(value){
 if(value===null||value===undefined)return '';
 const source=String(value);
 if(locale==='ko'||!source)return source;
 if(Object.hasOwn(english,source))return english[source];
 for(const {key,regex} of patterns){const match=source.match(regex);if(match)return t(key,...match.slice(1).map(value=>message(value)));}
 return source;
}
