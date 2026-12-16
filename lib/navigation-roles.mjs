import { evidenceRole, rationaleIntent } from './retrieval-policy.mjs';

// Navigation hints never establish authority, currency or answer correctness.
const parsed = new WeakMap();
const rolePatterns = {
 decision: /\b(?:decisions?|rationale|requirements?)\b|^(?:approved|ratified|applied|adopted)\b|결정|채택|승인된\s*(?:요구|정책)|적용\s*기록/i,
 verification: /\b(?:verification|validation|measurements?|tests?|rehearsals?|probes?|checks?|reviews?|results?|samples?|unverified|untested|unmeasured)\b|검증|측정|검사|검수|테스트|리허설|실험|미검증/i,
 issue: /\b(?:issues?|incidents?|postmortems?|root cause|error reports?)\b|이슈|장애|사고|원인\s*(?:분석|기록)/i,
};
export function requestedNavigationRoles(query) {
 if(typeof query!=='string')return [];
 const roles=[];
 if(rationaleIntent(query))roles.push('decision');
 if(/검증|측정|검사|검수|테스트|리허설|실험|\b(?:verification|validation|measurements?|tests?|rehearsals?|probes?|checks?|reviews?|samples?)\b/i.test(query))roles.push('verification');
 if(/원인|발생|이슈|장애|사고|\b(?:causes?|incidents?|issues?|postmortems?)\b/i.test(query))roles.push('issue');
 return roles;
}
function visibleLabels(text) {
 // Bound allocation as well as parsing; a source can be much larger than the prefix.
 const bytes=Buffer.from(text.slice(0,2049)),truncated=bytes.length>2048;
 let prefix=bytes.subarray(0,2048).toString('utf8');
 if(truncated)prefix=prefix.slice(0,Math.max(0,prefix.lastIndexOf('\n')+1));
 const lines=prefix.replace(/^\uFEFF/,'').split('\n').map(line=>line.replace(/\r$/,''));
 let start=0;
 if(/^---[ \t]*$/.test(lines[0])){
  const close=lines.findIndex((line,i)=>i>0&&/^(?:---|\.\.\.)[ \t]*$/.test(line));
  if(close<0)return [];
  start=close+1;
 }
 let fence=null,heading=null,paragraph=[],paragraphDone=false,comment=false,inline=null;
 for(const rawLine of lines.slice(start)){
  // Literal example markers cannot open parser state; active spans still need their closers.
  if(!fence&&!comment&&inline===null&&/^(?: {4}|\t| {0,3}>)/.test(rawLine))continue;
  const marker=rawLine.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
  if(marker&&!comment&&inline===null){
   if(!fence){if(marker[1][0]!=='`'||!marker[2].includes('`'))fence=marker[1];}
   else if(marker[1][0]===fence[0]&&marker[1].length>=fence.length&&!marker[2].trim())fence=null;
   if(paragraph.length)paragraphDone=true;
   continue;
  }
  if(fence)continue;
  let line='',cursor=0;
  while(cursor<rawLine.length){
   if(comment){const end=rawLine.indexOf('-->',cursor);if(end<0)break;comment=false;cursor=end+3;line+=' ';continue;}
   if(inline!==null){
    if(rawLine[cursor]==='`'){let end=cursor;while(rawLine[end]==='`')end++;if(end-cursor===inline)inline=null;cursor=end;}
    else cursor++;
    continue;
   }
   if(rawLine.startsWith('<!--',cursor)){comment=true;cursor+=4;line+=' ';continue;}
   if(rawLine[cursor]==='`'){let end=cursor;while(rawLine[end]==='`')end++;inline=end-cursor;cursor=end;line+=' ';continue;}
   line+=rawLine[cursor++];
  }
  const prose=line.trim();
  const atx=line.match(/^ {0,3}#{1,6}\s+(.+?)\s*#*\s*$/);
  if(atx){
   if(heading===null)heading=atx[1].trim();
   if(paragraph.length)paragraphDone=true;
   continue;
  }
  if(!prose){if(paragraph.length)paragraphDone=true;continue;}
  if(/^(?: {4}|\t| {0,3}>|\s*<!--)/.test(line))continue;
  if(!paragraphDone)paragraph.push(prose);
  if(heading!==null&&paragraphDone)break;
 }
 return [heading,paragraph.join(' ')].filter(Boolean);
}
export function navigationRoleHints(doc) {
 const text=typeof doc.text==='string'?doc.text:'',key=[text,doc.relative,doc.title,doc.kind],cached=parsed.get(doc);
 if(cached&&key.every((value,i)=>value===cached.key[i]))return cached.value;
 const labels=visibleLabels(text),roles=new Set(),filenameRole=evidenceRole({doc,heading:''});
 if(Object.hasOwn(rolePatterns,filenameRole))roles.add(filenameRole);
 for(const [role,pattern] of Object.entries(rolePatterns))if(labels.some(label=>pattern.test(label)))roles.add(role);
 const historical=labels.some(label=>/^(?:superseded|replaced|obsolete|deprecated|archived|historical)\b|^(?:대체됨|폐기됨|보관됨)(?:\s|[:：]|$)/i.test(label));
 const value={roles:[...roles],historical};parsed.set(doc,{key,value});return value;
}
export function matchesNavigationRole(doc,query) {
 const roles=requestedNavigationRoles(query);
 if(!roles.length)return false;
 const hints=navigationRoleHints(doc);
 return roles.some(role=>hints.roles.includes(role));
}
export function orderNavigationDocuments(documents,query,secondary=()=>0) {
 const requested=requestedNavigationRoles(query),old=/이전|과거|당시|옛|\b(?:old|previous|historical|superseded|replaced)\b/i.test(query),current=/현재|최신|지금|\b(?:current|latest|now)\b/i.test(query);
 if(!requested.length)return documents.map((doc,i)=>({doc,i,score:secondary(doc)})).sort((a,b)=>b.score-a.score||a.i-b.i).map(row=>row.doc);
 const rows=documents.map((doc,i)=>{const hints=navigationRoleHints(doc);return {doc,i,hints,matches:requested.filter(role=>hints.roles.includes(role)),secondary:secondary(doc)};});
 const temporal=row=>!row.matches.length||old===current?0:old?Number(!row.hints.historical):Number(row.hints.historical);
 const compare=(a,b)=>Number(Boolean(b.matches.length))-Number(Boolean(a.matches.length))||temporal(a)-temporal(b)||b.secondary-a.secondary||a.i-b.i;
 rows.sort(compare);
 const selected=[],seen=new Set(),covered=new Set();
 // Cover requested roles before map path/byte caps or the snapshot's two slots.
 while(covered.size<requested.length){
  const candidates=rows.filter(row=>!seen.has(row)&&row.matches.some(role=>!covered.has(role)));
  if(!candidates.length)break;
  candidates.sort((a,b)=>temporal(a)-temporal(b)||b.matches.filter(role=>!covered.has(role)).length-a.matches.filter(role=>!covered.has(role)).length||compare(a,b));
  const next=candidates[0];selected.push(next);seen.add(next);next.matches.forEach(role=>covered.add(role));
 }
 return [...selected,...rows.filter(row=>!seen.has(row))].map(row=>row.doc);
}
