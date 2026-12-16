import path from 'node:path';
export const MAX_ROUTED_QUERY_LENGTH=2048;
export function rationaleIntent(query) {
  return /왜|이유|근거|채택|결정|\b(?:why|rationale|decisions?|reasons?|adopt(?:ion|ed|ing)?)\b/i.test(query);
}
export function retrievalRequest(input) {
  if(!['fixed','adaptive'].includes(input.selection??'fixed'))throw new Error('Selection must be fixed or adaptive');
  if(input.symbol&&(input.symbol.length>128||!/^[$A-Z_a-z][\w$]*$/.test(input.symbol)))throw new Error('Symbol must be a simple identifier');
  let queries=input.queries;
  if(typeof queries==='string'){try{queries=JSON.parse(queries);}catch{throw new Error('Queries must be a JSON array');}}
  if(queries!==undefined&&input.query!==undefined)throw new Error('Use query or queries, not both');
  if(queries!==undefined){
    if(!Array.isArray(queries)||!queries.length||queries.length>6||queries.some(q=>typeof q!=='string'||!q.trim()||q.length>256))throw new Error('Queries must contain 1..6 nonempty facets, each at most 256 characters');
  }else{
    const query=input.query??input.symbol;
    if(typeof query!=='string'||!query.trim()||query.length>MAX_ROUTED_QUERY_LENGTH)throw new Error(`Query must be 1..${MAX_ROUTED_QUERY_LENGTH} UTF-16 code units`);
    const parts=query.split(/[①②③④⑤⑥]|(?:^|\n)\s*\d+[.)]\s+/u);
    queries=parts.length>=3&&parts.length<=7?parts.slice(1).map(p=>(parts[0]+' '+p).trim()):[query];
  }
  const facets=queries.map((query,i)=>({id:'q'+(i+1),query:query.trim()+(input.symbol&&!query.includes(input.symbol)?' '+input.symbol:'')}));
  const query=(input.queries!==undefined?facets.map(f=>f.query).join(' '):input.query??input.symbol)+(input.symbol&&!(input.query??'').includes(input.symbol)?' '+input.symbol:'');
  return {args:{...input,query},facets};
}
export function evidenceRole(chunk) {
  const file=path.basename(chunk.doc.relative),label=file+' '+chunk.heading;
  if(chunk.doc.kind==='code'){
    if(/(?:^|[/\\])(?:tests?|fixtures)(?:[/\\])|(?:\.test\.|\.spec\.|-cases\.)/i.test(chunk.doc.relative))return 'test';
    if(/\.(?:md|txt)$/i.test(file))return 'reference';
    return 'implementation';
  }
  if(/(?:issue map|follow-ups|index|hub)/i.test(file))return 'index';
  if(/decision|결정|rationale/i.test(label))return 'decision';
  if(/issue|이슈|incident/i.test(label))return 'issue';
  if(/verification|validation|검증|측정|검사와 한계/i.test(label))return 'verification';
  if(chunk.doc.kind==='cheatsheet')return 'cheatsheet';
  if(/active context|session brief|summary|요약/i.test(file))return 'summary';
  return 'reference';
}
export function roleWeight(chunk,query,role=evidenceRole(chunk)) {
  if(/원인|발생|cause|incident/i.test(query))return role==='issue'?1.7:role==='summary'||role==='index'?.7:1;
  if(rationaleIntent(query))return role==='decision'?1.8:role==='summary'||role==='index'?.7:1;
  if(/검증|측정|실험|verification|measurement/i.test(query))return role==='verification'?1.6:role==='summary'||role==='index'?.8:1;
  if(chunk.doc.kind==='code'&&!/테스트|test|spec/i.test(query))return role==='test'?.65:role==='reference'?.75:1;
  return 1;
}
export function evidenceRequirements(query) {
  if(!/원인|왜.{0,30}발생|cause/i.test(query))return [];
  return /과거|당시|이전|이력|기록|최근|historical|previous|incident/i.test(query)?['historical-cause-needs-explicit-record']:['causal-claim-needs-direct-evidence'];
}
