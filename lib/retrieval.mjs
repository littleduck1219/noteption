import {buildPreparedNavigationStore,lookupPreparedNavigationStore,sourceSymbolSnapshotStore} from './source-navigation-store.mjs';
import { sourceCallContext } from './source-call-context.mjs';
import { sourceSymbolMap, sourceFileSymbols } from './source-symbol-map.mjs';
import { sourceCallLinks } from './source-call-links.mjs';
import { navigationSnapshotCandidates, missingNavigationRoles } from './navigation-snapshots.mjs';
import { knowledgeNavigation, sourceKnowledgeNavigation } from './knowledge-navigation.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { resolveStorage } from './storage.mjs';
import { MAX_ROUTED_QUERY_LENGTH, retrievalRequest, evidenceRole as baseEvidenceRole, roleWeight, evidenceRequirements } from './retrieval-policy.mjs';
import { codeContextChunks, codeDeclarationSites, codeTopLevelCallableSite, completeCodeChunk, controlEvidence, codeGuardContext, codeTemplateContent } from './code-context.mjs';
import { retrievalRoute, sourceDocuments, sourceNavigation, sourceProjectMap, sourcePathMap } from './source-retrieval.mjs';

function evidenceRole(chunk) {
  const role=baseEvidenceRole(chunk);
  return role==='implementation'&&codeTemplateContent(chunk)?'reference':role;
}

const MAX_FILE = 1_048_576;
const MAX_FILES = 5000;
const MAX_SCAN = 16 * MAX_FILE;
const digest = value => createHash('sha256').update(value).digest('hex');
const normal = value => value.normalize('NFKC').toLocaleLowerCase();
const stop = new Set('a an the is are of to in for and or how what does do this with project noteption 프로젝트 문서 대해 알려줘 어떻게 방법'.split(' '));
function tokens(value, code = false) {
  const out = [];
  for (const raw of value.normalize('NFKC').match(/[\p{L}\p{N}_-]+/gu) ?? []) {
    const parts = code ? raw.replace(/([A-Z]+)([A-Z][a-z])/g,'$1 $2').replace(/([a-z0-9])([A-Z])/g,'$1 $2').split(/[_\s-]+/) : [];
    for (const word of new Set([raw,...parts].map(normal))) {
      if (!word || stop.has(word)) continue;
      out.push(word);
      if (/^[가-힣]{3,}$/.test(word)) for (let i = 0; i < word.length - 1; i++) out.push(word.slice(i, i + 2));
    }
  }
  return out;
}

function textFile(file) {
  const stat = fs.lstatSync(file);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size > MAX_FILE) throw new Error(`Invalid or oversized file: ${file}`);
  const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(fs.readFileSync(file));
  if (text.includes('\0')) throw new Error(`NUL in file: ${file}`);
  return text;
}
function json(file, missing) {
  try { return JSON.parse(textFile(file).replace(/^\uFEFF/, '')); }
  catch (error) { if (error.code === 'ENOENT' && missing !== undefined) return missing; throw error; }
}
function guarded(root, relative) {
  if (typeof relative !== 'string' || !relative || path.isAbsolute(relative) || relative.split(/[\\/]/).includes('..') || relative.includes('\\') || /^[A-Za-z]:/.test(relative)) throw new Error('Invalid child path');
  const base = fs.realpathSync(root), target = path.resolve(base, relative);
  if (!target.startsWith(base + path.sep)) throw new Error('Path escapes root');
  let current = base;
  for (const part of path.relative(base, target).split(path.sep)) {
    current = path.join(current, part);
    if (fs.lstatSync(current).isSymbolicLink()) throw new Error('Symlink path is not allowed');
  }
  return target;
}
function projectContext(args, withWiki = true) {
  const home = args.home ?? os.homedir(), dir = path.join(home, '.noteption');
  const registry = json(path.join(dir, 'projects.json'), []);
  if (!Array.isArray(registry)) throw new Error('Invalid project registry');
  const rows = registry.filter(p => p && typeof p.id === 'string' && typeof p.wikiRoot === 'string' && typeof p.storageRoot === 'string');
  const selector = args.project;
  let matches;
  if (selector) {
    matches = rows.filter(p => p.id === selector);
    if (!matches.length) matches = rows.filter(p => [p.name, p.slug].some(v => typeof v === 'string' && normal(v) === normal(selector)));
  } else {
    const cwd = fs.realpathSync(args.projectPath ?? process.cwd());
    matches = rows.filter(p => { try { return p.projectPath && fs.realpathSync(p.projectPath) === cwd; } catch { return false; } });
  }
  if (matches.length > 1) throw new Error('Ambiguous project; select an explicit project ID.');
  if (!matches.length) throw new Error('No registered project. Select --project <id> or connect explicitly; retrieval does not run setup.');
  const project = matches[0];
  if (!project.id || project.id.length > 128 || typeof project.name !== 'string' || project.name.length > 128) throw new Error('Invalid project identity');
  const wiki = withWiki ? guarded(project.storageRoot, path.relative(path.resolve(project.storageRoot), path.resolve(project.wikiRoot))) : null;
  if (withWiki && !fs.statSync(wiki).isDirectory()) throw new Error('Project wiki is not a directory');
  return { project, wiki, config: path.join(dir, 'config.json') };
}
function rootsFor(ctx, args, warnings) {
  const roots = args.scope === 'cheatsheet' ? [] : [{ kind: 'wiki', root: ctx.wiki }];
  if (args.scope && !['project', 'cheatsheet'].includes(args.scope)) throw new Error('Scope must be project or cheatsheet');
  try {
    const config = json(ctx.config, {});
    if (!config.storage && !config.vault) return roots;
    const storage = resolveStorage({}, config, {});
    if (fs.realpathSync(ctx.project.storageRoot) !== storage.root) throw new Error('Selected project belongs to a different storage root');
    let links = null;
    if (args.scope !== 'cheatsheet') {
      const emptyRelations={version:1,links:{}};
      let relations;
      try { relations=json(guarded(storage.root,'.noteption/cheatsheet-links.json'),emptyRelations); }
      catch(error) { if(error.code!=='ENOENT')throw error;relations=emptyRelations; }
      if (relations.version !== 1 || !relations.links || typeof relations.links !== 'object' || Array.isArray(relations.links)) throw new Error('Invalid cheatsheet relationships');
      if(!Object.values(relations.links).some(ids=>Array.isArray(ids)&&ids.includes(ctx.project.id)))return roots;
      links = relative => {
        const key = path.isAbsolute(storage.cheatsheetsRoot) ? `external:${path.join(folder, relative)}` : path.join(storage.cheatsheetsRoot, relative);
        return Array.isArray(relations.links[key]) && relations.links[key].includes(ctx.project.id);
      };
    }
    // Full storage validation still runs above; open the optional folder only when selected.
    const folder = path.isAbsolute(storage.cheatsheetsRoot) ? fs.realpathSync(storage.cheatsheetsRoot) : guarded(storage.root, storage.cheatsheetsRoot);
    roots.push({ kind: 'cheatsheet', root: folder, include: links });
  } catch (error) { warnings.push(`Shared references unavailable: ${error.message}`); }
  return roots;
}
function limits(args) {
  const budget = Number(args.budget ?? 6000), limit = Number(args.limit ?? 3);
  if (!Number.isInteger(budget) || budget < 1500 || budget > 24000 || !Number.isInteger(limit) || limit < 1 || limit > 10) throw new Error('Budget must be 1500..24000 bytes; limit must be 1..10.');
  return { budget, limit };
}
function bounded(result, budget) {
  while (result.warnings?.length && Buffer.byteLength(JSON.stringify(result)) > budget) { result.warnings.pop(); result.truncated = true; }
  if (Buffer.byteLength(JSON.stringify(result)) > budget) throw new Error('Budget is too small for response metadata; increase --budget.');
  return result;
}
function encode(ctx, doc, from, to) {
  return Buffer.from(JSON.stringify({ project: ctx.project.id, root: digest(doc.root), kind: doc.kind, relative: doc.relative, from, to, hash: doc.hash })).toString('base64url');
}
function decode(ref) {
  if (typeof ref !== 'string' || ref.length > 4096 || !/^[A-Za-z0-9_-]+$/.test(ref)) throw new Error('Invalid reference');
  let value; try { value = JSON.parse(Buffer.from(ref, 'base64url').toString('utf8')); } catch { throw new Error('Invalid reference'); }
  if (!value || !/^[a-f0-9]{64}$/.test(value.root) || typeof value.project !== 'string' || !['wiki', 'cheatsheet'].includes(value.kind) || typeof value.relative !== 'string' || !/^[a-f0-9]{64}$/.test(value.hash) || !Number.isInteger(value.from) || !Number.isInteger(value.to) || value.from < 0 || value.to <= value.from || value.to - value.from > 2000) throw new Error('Invalid reference');
  return value;
}
function lineAt(offsets, position) {
  let lo = 0, hi = offsets.length;
  while (lo < hi) { const mid = (lo + hi) >>> 1; if (offsets[mid] <= position) lo = mid + 1; else hi = mid; }
  return lo;
}
// Only a leading, closed Markdown frontmatter block is metadata. Preserve its
// original text and offsets; scalar recognition deliberately excludes complex YAML.
function frontmatterEnd(lines) {
  if (!/^\uFEFF?---[ \t]*\r?$/.test(lines[0])) return null;
  return lines.findIndex((line, i) => i > 0 && /^---[ \t]*\r?$/.test(line));
}
function inactiveFrontmatter(text) {
  const lines = text.split('\n'), end = frontmatterEnd(lines);
  if (end === null || end < 0) return false;
  return lines.slice(1, end).some(line => /^(?:state|status):[ \t]*(?:SUPERSEDED|RETIRED|archived|'(?:SUPERSEDED|RETIRED|archived)'|"(?:SUPERSEDED|RETIRED|archived)")(?:[ \t]+#.*|[ \t]*)\r?$/i.test(line));
}
// One structural scan per indexed text, shared by chunking and contextual expansion.
const sectionStructures=new WeakMap();
function sectionStructure(doc) {
  const cached=sectionStructures.get(doc);if(cached?.text===doc.text)return cached;
  const markdown=doc.kind!=='code'||path.extname(doc.relative).toLowerCase()==='.md';
  const lines=doc.text.split('\n'),offsets=[];let at=0;
  for(const line of lines){offsets.push(at);at+=line.length+1;}
  const metadataEnd=markdown?frontmatterEnd(lines):null;
  const spans=[],value={text:doc.text,markdown,offsets,spans,verificationSpans:[],siblings:new Map()};
  sectionStructures.set(doc,value);
  // Source Markdown retains metadata bytes as searchable source. They are a
  // nonstructural prefix; an unclosed source block likewise stays searchable.
  const sourceMarkdown=markdown&&doc.kind==='code';
  if(metadataEnd!==null&&metadataEnd<0&&!sourceMarkdown)return value;
  const first=metadataEnd===null?0:metadataEnd<0?lines.length:metadataEnd+1;
  const start=sourceMarkdown?0:offsets[first]??doc.text.length;
  let current={from:start,to:doc.text.length,end:doc.text.length,bodyFrom:start,heading:doc.title,level:0,parent:null},fence=null;
  const stack=[];
  for(let i=first;markdown&&i<lines.length;i++){
    const line=(i===0?lines[i].replace(/^\uFEFF/,''):lines[i]).replace(/\r$/,'');
    const marker=line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
    if(marker){
      if(!fence){if(marker[1][0]!=='`'||!marker[2].includes('`'))fence=marker[1];}
      else if(marker[1][0]===fence[0]&&marker[1].length>=fence.length&&/^\s*$/.test(marker[2]))fence=null;
      continue;
    }
    const match=!fence&&line.match(/^ {0,3}(#{1,6})[ \t]+(.+)/);
    if(!match)continue;
    if(offsets[i]>current.from){current.to=offsets[i];spans.push(current);}
    while(stack.length&&stack.at(-1).level>=match[1].length)stack.pop().end=offsets[i];
    current={from:offsets[i],to:doc.text.length,end:doc.text.length,bodyFrom:offsets[i+1]??doc.text.length,heading:match[2].trim(),level:match[1].length,parent:stack.at(-1)??null};
    stack.push(current);
  }
  spans.push(current);
  for(const span of spans){
    if(!span.level)continue;
    const siblings=value.siblings.get(span.parent)??[];siblings.push(span);value.siblings.set(span.parent,siblings);
    if(verificationHeading(span.heading))value.verificationSpans.push(span);
  }
  return value;
}
function sections(ctx, doc, withRef = true) {
  const {markdown,offsets,spans}=sectionStructure(doc),chunks=[];
  for (const span of spans) {
    const spanText = doc.text.slice(span.from, span.to);
    const bodyCheck = span.from === 0 ? spanText.replace(/^\uFEFF/, '') : spanText;
    if (!(markdown ? bodyCheck.replace(/^ {0,3}#{1,6}[ \t]+.*$/gm, '') : bodyCheck).trim()) continue;
    let from = span.from;
    while (from < span.to) {
      let to = from, bytes = 0;
      for (const char of doc.text.slice(from, span.to)) { const size = Buffer.byteLength(char); if (bytes + size > 1000) break; bytes += size; to += char.length; }
      if (to < span.to) { const newline = doc.text.lastIndexOf('\n', to - 1); if (newline > from + 80) to = newline + 1; }
      const text = doc.text.slice(from, to);
      if (text.trim()) chunks.push({ doc, heading: span.heading, text, from, to, start: lineAt(offsets, from), end: lineAt(offsets, to - 1), ref: !withRef || doc.kind === 'code' ? null : encode(ctx, doc, from, to) });
      from = to;
    }
  }
  return chunks;
}
const verificationHeading=heading=>/검증|검사|테스트|실험|측정|관측|관찰|결과|\b(?:verification|validation|tests?|testing|results?|measurements?|outcomes?|observations?|evaluation|experiments?|benchmarks?)\b/i.test(heading.replace(/미검증|미확인|검증하지(?: 않은)?|검증 안(?: 된)?/g,''));
const limitationHeading=heading=>/한계|제약|주의|미검증|미확인|불확실|범위|유의|\b(?:caveats?|limitations?|limits?|unverified|scope|constraints?|uncertaint(?:y|ies)|warnings?|cautions?)\b|not verified/i.test(heading);
function siblingScope(structure,span) {
  const siblings=structure.siblings.get(span.parent),position=siblings.indexOf(span);
  let first=position,last=position;
  while(first>0&&limitationHeading(siblings[first-1].heading))first--;
  while(last+1<siblings.length&&limitationHeading(siblings[last+1].heading))last++;
  return {from:siblings[first].from,to:siblings[last].end};
}
function scopePathIsAdjacent(structure,span,ancestor,before) {
  for(let branch=span;branch!==ancestor;branch=branch.parent){
    if(!branch)return false;
    const siblings=structure.siblings.get(branch.parent),position=siblings.indexOf(branch);
    const between=before?siblings.slice(0,position):siblings.slice(position+1);
    if(between.some(s=>!limitationHeading(s.heading)))return false;
  }
  return true;
}
function verificationContext(chunk) {
  const structure=sectionStructure(chunk.doc);if(!structure.markdown)return null;
  const {offsets}=structure,applicable=[];
  for(const span of structure.verificationSpans){
    if(span.from>=chunk.to||span.end<=chunk.from)continue;
    // A heading alone is not positive verification evidence. Descendant bodies
    // can belong to empty result containers, but broad titles must not force
    // unrelated background into a more specific selected result subsection.
    const body=chunk.doc.text.slice(Math.max(chunk.from,span.bodyFrom),Math.min(chunk.to,span.end));
    if(body.replace(/^ {0,3}#{1,6}[ \t]+.*$/gm,'').trim())applicable.push(span);
  }
  if(!applicable.length)return null;
  const mostSpecific=applicable.filter(span=>!applicable.some(other=>other.from>span.from&&other.end<=span.end));
  const applicableSet=new Set(applicable),required=[];
  for(const span of mostSpecific){
    const range=siblingScope(structure,span);
    // Ancestor-adjacent caveats still apply through empty/nested containers,
    // only on a side reachable without crossing an unrelated sibling topic.
    for(let ancestor=span.parent;ancestor;ancestor=ancestor.parent){
      if(!applicableSet.has(ancestor))continue;
      const broader=siblingScope(structure,ancestor);
      if(broader.from<ancestor.from&&scopePathIsAdjacent(structure,span,ancestor,true))range.from=Math.min(range.from,broader.from);
      if(broader.to>ancestor.end&&scopePathIsAdjacent(structure,span,ancestor,false))range.to=Math.max(range.to,broader.to);
    }
    required.push(range);
  }
  const from=Math.min(chunk.from,...required.map(r=>r.from)),to=Math.max(chunk.to,...required.map(r=>r.to));
  let proposal=null;
  // UTF16 length is a cheap lower bound on UTF8 bytes. Oversized scopes need
  // only an omission signal; do not repeatedly measure their entire bodies.
  if(to-from<=4096){
    const text=chunk.doc.text.slice(from,to);
    if(Buffer.byteLength(text)<=4096)proposal={...chunk,from,to,text,start:lineAt(offsets,from),end:lineAt(offsets,to-1)};
  }
  return {required,proposal};
}
function mergedIntervals(ranges) {
  const merged=[];
  for(const range of ranges.map(({from,to})=>({from,to})).sort((a,b)=>a.from-b.from)){
    const previous=merged.at(-1);
    if(previous&&range.from<=previous.to)previous.to=Math.max(previous.to,range.to);
    else merged.push(range);
  }
  return merged;
}
function missingVerificationRanges(chunks,describe=verificationContext) {
  const groups=new Map(),missing=[];
  for(const chunk of chunks){
    const key=JSON.stringify([chunk.doc.path,chunk.doc.hash]);
    const group=groups.get(key)??{doc:chunk.doc,returned:[],required:[]};
    group.returned.push(chunk);
    group.required.push(...(describe(chunk)?.required??[]));
    groups.set(key,group);
  }
  for(const {doc,returned,required} of groups.values()){
    const accepted=mergedIntervals(returned);
    for(const range of mergedIntervals(required)){
      let cursor=range.from;
      for(const original of accepted){
        if(original.to<=cursor)continue;
        if(original.from>=range.to)break;
        if(original.from>cursor)missing.push({doc,from:cursor,to:Math.min(original.from,range.to)});
        cursor=Math.max(cursor,original.to);
        if(cursor>=range.to)break;
      }
      if(cursor<range.to)missing.push({doc,from:cursor,to:range.to});
    }
  }
  return missing;
}
function markIncompleteVerification(result,chunks) {
  const missing=missingVerificationRanges(chunks);
  if(missing.length){
    if(!result.requirements.includes('verification-context-incomplete'))result.requirements.push('verification-context-incomplete');
    result.truncated=true;
  }
  return missing;
}
function appendContextNavigation(result,missing,budget) {
  if(!missing.length)return;
  const sections=[],navigation={ranked:false,sections,truncated:true};
  for(const {doc,from,to} of missing){
    if(sections.length>=4)break;
    const {offsets}=sectionStructure(doc);
    sections.push({path:doc.path,start:lineAt(offsets,from),end:lineAt(offsets,to-1),offsets:{unit:'utf16',from,to}});
    navigation.truncated=sections.length<missing.length;
    if(Buffer.byteLength(JSON.stringify({...result,contextNavigation:navigation}))>budget){sections.pop();navigation.truncated=true;}
  }
  if(sections.length)result.contextNavigation=navigation;
}
function scan(ctx, args) {
  const warnings = [], documents = []; let count = 0, bytes = 0, truncated = false;
  const roots = rootsFor(ctx, args, warnings);
  function visit(root, relative = '', depth = 0) {
    if (depth > 32 || count >= MAX_FILES || bytes >= MAX_SCAN) { truncated = true; return; }
    let entries; try { entries = fs.readdirSync(path.join(root.root, relative), { withFileTypes: true }).sort((a,b) => a.name.localeCompare(b.name)); } catch (e) { warnings.push(e.message); return; }
    for (const e of entries) {
      if (e.name.startsWith('.') || e.name.includes('sync-conflict') || e.isSymbolicLink()) continue;
      const rel = path.join(relative, e.name);
      if (e.isDirectory()) { visit(root, rel, depth + 1); continue; }
      if (!e.isFile() || !e.name.toLowerCase().endsWith('.md') || root.include && !root.include(rel)) continue;
      if (count >= MAX_FILES || bytes >= MAX_SCAN) { truncated = true; break; }
      count++;
      try {
        const file = guarded(root.root, rel), text = textFile(file);
        if (bytes + Buffer.byteLength(text) > MAX_SCAN) { truncated = true; continue; }
        bytes += Buffer.byteLength(text);
        if (inactiveFrontmatter(text)) continue;
        documents.push({ kind: root.kind, root: root.root, relative: rel, path: file, text, hash: digest(text), title: path.basename(rel, '.md').replace(/^[^\p{L}\p{N}]+/u, '') });
      } catch (e) { warnings.push(e.message); }
    }
  }
  roots.forEach(root => visit(root));
  return { roots, documents, warnings: warnings.slice(0,3), truncated, chunks: documents.flatMap(doc => sections(ctx, doc)) };
}
function entry(chunk) {
  return { ref: chunk.ref, kind: chunk.doc.kind, title: chunk.doc.title, heading: chunk.heading, path: chunk.doc.path, start: chunk.start, end: chunk.end, text: chunk.text };
}
function rankingIndex(chunks, expand, cache) {
  let indexes=cache?.get(chunks);
  if(indexes?.has(expand))return indexes.get(expand);
  const rows=chunks.map(chunk=>{
    const bag=new Map();for(const term of tokens(chunk.text,expand))bag.set(term,(bag.get(term)??0)+1);
    return {bag,length:[...bag.values()].reduce((a,v)=>a+v,0),labels:new Set(tokens(chunk.doc.title+' '+chunk.heading,expand))};
  });
  const index={rows,avg:rows.reduce((sum,row)=>sum+row.length,0)/Math.max(1,rows.length)};
  if(cache){if(!indexes){indexes=new Map();cache.set(chunks,indexes);}indexes.set(expand,index);}
  return index;
}
function rankChunks(chunks, query, code = false, routed = false, cache) {
  if (code) query=query.replace(/(?:함수|구현|코드|정의|심벌|소스)(?:는|의|을|를|이|가|에서)?/gu,' ').replace(/\b(?:function|implementation|source|defined|code)\b/gi,' ');
  let terms = [...new Set(tokens(query))];
  let index=rankingIndex(chunks,false,cache),bags=index.rows.map(row=>row.bag);
  // Preserve exact lexical ranking; identifier parts are a fallback for an empty source pool.
  const expandIdentifiers = code && !bags.some(bag => terms.some(term => bag.has(term)));
  if(expandIdentifiers){terms=[...new Set(tokens(query,true))];index=rankingIndex(chunks,true,cache);bags=index.rows.map(row=>row.bag);}
  const avg=index.avg;
  const df = new Map(terms.map(t => [t, bags.filter(b => b.has(t)).length]));
  return chunks.map((chunk,i) => {
    const {bag,length,labels}=index.rows[i]; let score = 0;
    for (const term of terms) { const tf = bag.get(term) ?? 0, idf = Math.log(1 + (bags.length - df.get(term) + .5)/(df.get(term) + .5)); if (tf) score += idf * tf * 2.2 / (tf + 1.2 * (.25 + .75 * length / (avg || 1))); if (labels.has(term)) score += idf * (routed ? (tf ? .7 : .15) : 2); }
    if(routed)score*=roleWeight(chunk,query,evidenceRole(chunk));
    if(routed&&chunk.context)score*=chunk.context.relation==='declaration'?1.3:1.15;
    return { chunk, score, matched: terms.filter(term => bag.has(term)) };
  }).filter(r => r.score > 0).sort((a,b) => b.score-a.score || a.chunk.doc.path.localeCompare(b.chunk.doc.path) || (routed ? a.chunk.from-b.chunk.from : b.chunk.from-a.chunk.from));
}
export function queryMemory(args) {
  if (typeof args.query !== 'string' || !args.query.trim() || args.query.length > 512) throw new Error('Query must be 1..512 characters');
  const bounds = limits(args), ctx = projectContext(args), index = scan(ctx, args);
  const ranked = rankChunks(index.chunks, args.query);
  const result = { status: 'MISS', engine: 'lexical-section-v1', project: { id: ctx.project.id, name: ctx.project.name }, results: [], warnings: index.warnings, truncated: index.truncated, omittedByBudget: 0 };
  bounded(result, bounds.budget - 80);
  const perFile = new Map();
  for (const { chunk } of ranked) {
    if (result.results.length >= bounds.limit) break;
    if ((perFile.get(chunk.doc.path) ?? 0) >= 2) continue;
    const candidate = entry(chunk);
    result.results.push(candidate);
    if (Buffer.byteLength(JSON.stringify(result)) > bounds.budget - 80) { result.results.pop(); result.omittedByBudget++; continue; }
    perFile.set(chunk.doc.path, (perFile.get(chunk.doc.path) ?? 0) + 1);
  }
  result.status = result.results.length ? 'MATCH' : ranked.length ? 'BUDGET' : 'MISS';
  return bounded(result, bounds.budget);
}
function selected(args) {
  const ref = decode(args.ref), ctx = projectContext(args);
  if (ref.project !== ctx.project.id) throw new Error('Reference belongs to a different project');
  const warnings = [], roots = rootsFor(ctx, { ...args, scope: ref.kind === 'cheatsheet' && args.scope === 'cheatsheet' ? 'cheatsheet' : 'project' }, warnings), root = roots.find(r => r.kind === ref.kind);
  if (!root || digest(root.root) !== ref.root || root.include && !root.include(ref.relative)) throw new Error('Reference is outside the selected scope');
  const file = guarded(root.root, ref.relative), text = textFile(file);
  if (!file.toLowerCase().endsWith('.md')) throw new Error('Reference must point to Markdown');
  if (digest(text) !== ref.hash || ref.to > text.length) throw new Error('Source changed. Query again before using this reference.');
  const doc = { kind: ref.kind, path: file, root: root.root, relative: ref.relative, title: path.basename(file,'.md'), text, hash: ref.hash };
  return { ctx, doc, ref };
}
export function readMemory(args) {
  const { doc, ref } = selected(args), before = doc.text.slice(0, ref.from), text = doc.text.slice(ref.from, ref.to);
  return bounded({ path: doc.path, start: before.split('\n').length, end: (before+text).split('\n').length - (text.endsWith('\n') ? 1 : 0), text, hash: ref.hash }, limits(args).budget);
}
export function exploreMemory(args) {
  const { ctx, doc } = selected(args), bounds = limits(args), index = scan(ctx,args), targets = [];
  for (const m of doc.text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]+)?\]\]|\]\(([^)]+\.md(?:#[^)]*)?)\)/g)) {
    let name = (m[1] ?? m[2]).split('#')[0];try { name = decodeURIComponent(name); } catch { continue; }
    if (!name || /^(?:[a-z]+:|\/)/i.test(name)) continue;
    const filename = name.replace(/\.md$/i,'') + '.md';
    const resolved = [path.resolve(path.dirname(doc.path), filename)];
    if (m[1]) resolved.push(path.resolve(doc.root, filename), path.resolve(ctx.project.storageRoot, filename));
    const matches = index.documents.filter(d => resolved.includes(d.path) || d.title === name || path.basename(d.relative,'.md') === name);
    if (matches.length !== 1 || targets.includes(matches[0])) continue;targets.push(matches[0]);
  }
  const result = { source: doc.path, links: [], warnings: index.warnings, truncated: index.truncated };
  bounded(result, bounds.budget - 80);
  for (const target of targets) {
    const c = index.chunks.find(c => c.doc === target);if (!c || result.links.length >= bounds.limit) continue;
    result.links.push({ title: target.title, path: target.path, ref: c.ref });
    if (Buffer.byteLength(JSON.stringify(result)) > bounds.budget) { result.links.pop(); result.truncated = true; }
  }
  return bounded(result, bounds.budget);
}

// Prefer candidates that add query terms rather than repeated title matches.
function diverseCandidates(ranked) {
  const remaining=[...ranked],covered=new Set(),out=[];
  while(remaining.length){
    let best=0,bestScore=-Infinity;
    for(let i=0;i<remaining.length;i++){
      const row=remaining[i],novel=row.matched.filter(t=>!covered.has(t)).length;
      const score=row.score*(.15+.85*novel/Math.max(1,row.matched.length));
      if(score>bestScore){best=i;bestScore=score;}
    }
    const [row]=remaining.splice(best,1);out.push(row);row.matched.forEach(t=>covered.add(t));
    if(out.length>=100)break;
  }
  return out;
}
function adjacentEvidence(chunk, query, cache) {
  if(cache?.expanded.has(chunk))return cache.expanded.get(chunk);
  const terms=cache?.terms??new Set(tokens(query)),present=new Set(tokens(chunk.text));
  let neighbors=cache?.neighbors.get(chunk.doc);
  if(!neighbors){neighbors=sections(null,chunk.doc,false).sort((a,b)=>a.from-b.from).map(c=>({...c,words:tokens(c.text)}));cache?.neighbors.set(chunk.doc,neighbors);}
  let from=chunk.from,to=chunk.to,changed=true;
  while(changed){changed=false;
    for(const c of neighbors){
      if(c.to!==from&&c.from!==to)continue;
      const extra=c.words.filter(t=>terms.has(t)&&!present.has(t));if(!extra.length)continue;
      const text=chunk.doc.text.slice(Math.min(from,c.from),Math.max(to,c.to));
      if(Buffer.byteLength(text)>1800)continue;
      from=Math.min(from,c.from);to=Math.max(to,c.to);c.words.forEach(t=>present.add(t));changed=true;
    }
  }
  const expanded={...chunk,from,to,text:chunk.doc.text.slice(from,to),start:chunk.doc.text.slice(0,from).split('\n').length,end:chunk.doc.text.slice(0,to-1).split('\n').length};
  cache?.expanded.set(chunk,expanded);return expanded;
}
function smallKnowledgeDocument(chunk) {
  if(chunk.doc.kind==='code'||['summary','index'].includes(evidenceRole(chunk))||Buffer.byteLength(chunk.doc.text)>4096)return null;
  const text=chunk.doc.text;
  return {...chunk,from:0,to:text.length,text,start:1,end:text.slice(0,-1).split('\n').length,extent:'document'};
}
function originalEvidence(chunk, format = 'json') {
  const evidence={...(chunk.extent?{extent:chunk.extent}:{}),role:evidenceRole(chunk),rootId:chunk.doc.kind==='code'?'source':chunk.doc.kind,relativePath:chunk.doc.relative,...(chunk.context?{context:chunk.context}:{}),kind:chunk.doc.kind,heading:chunk.heading,path:chunk.doc.path,start:chunk.start,end:chunk.end,offsets:{unit:'utf16',from:chunk.from,to:chunk.to},hash:chunk.doc.hash,text:chunk.text};
  if(format==='numbered'){
    // Locators describe only the indexed snapshot, not claim entailment or
    // absence elsewhere. Account for these fields before evidence admission.
    evidence.citationRange=`${chunk.start}-${chunk.end}`;
    evidence.citationScope=chunk.from===0&&chunk.to===chunk.doc.text.length?'full-file':'excerpt';
    // Split only on physical LF boundaries. Retain CR, BOM, literal prefixes and
    // partial first/last lines; a final LF must not create a synthetic extra row.
    const lines=chunk.text.split('\n');
    evidence.numberedText=lines.map((line,i)=>i===lines.length-1&&line===''?'':`${chunk.start+i}: ${line}`).join('\n');
    delete evidence.text;
  }
  return evidence;
}
function navigationOriginals(selected,format) {
  return {ranked:false,lexicalMatch:false,reason:selected.reason,results:selected.documents.map(doc=>originalEvidence({doc,heading:doc.title,from:0,to:doc.text.length,text:doc.text,start:1,end:doc.text.slice(0,-1).split('\n').length,extent:'document'},format))};
}
// Conservative presence proof: any eligible Markdown declines the fast path,
// even if a later full scan might classify that document as inactive.
function emptyKnowledgeTrees(roots) {
  let visited=0;const directories=[];
  const stamp=stat=>[stat.dev,stat.ino,stat.mtimeMs,stat.ctimeMs];
  function check(file,expected){
    const stat=fs.lstatSync(file);
    if(stat.isSymbolicLink()||!stat.isDirectory()||fs.realpathSync(file)!==file)throw new Error('Knowledge directory changed');
    const value=stamp(stat);if(expected&&JSON.stringify(value)!==JSON.stringify(expected))throw new Error('Knowledge directory changed');
    return value;
  }
  function visit(root,relative='',depth=0){
    const current=relative?guarded(root.root,relative):fs.realpathSync(root.root),before=check(current);
    directories.push([current,before]);const dir=fs.opendirSync(current,{bufferSize:32});
    try{
      for(let entry;(entry=dir.readSync());){
        if(++visited>5000)throw new Error('Knowledge presence limit');
        if(entry.name.startsWith('.')||entry.name.includes('sync-conflict')||entry.isSymbolicLink())continue;
        const rel=path.join(relative,entry.name),file=guarded(root.root,rel),stat=fs.lstatSync(file);
        if(stat.isSymbolicLink())throw new Error('Knowledge directory changed');
        if(stat.isDirectory()){
          if(depth>=32)throw new Error('Knowledge presence depth');
          visit(root,rel,depth+1);
        }else if(stat.isFile()&&entry.name.toLowerCase().endsWith('.md')&&(!root.include||root.include(rel)))throw new Error('Knowledge document present');
      }
    }finally{dir.closeSync();}
    check(current,before);
  }
  roots.forEach(root=>visit(root));
  return ()=>directories.forEach(([file,before])=>check(file,before));
}

function knowledgeDependency(base,relative){
  try{const file=guarded(base,relative);return [file,digest(textFile(file))];}
  catch(error){if(error.code==='ENOENT')return [path.resolve(fs.realpathSync(base),relative),'missing'];throw error;}
}

/** Empty registered knowledge + unread source paths; never source body evidence. */
export function emptyKnowledgeSourceMap(input={}) {
  try{
    if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(key=>!['home','projectPath'].includes(key))||typeof input.home!=='string'||!input.home||typeof input.projectPath!=='string'||!input.projectPath)return null;
    const home=fs.realpathSync(input.home),ctx=projectContext(input);
    const dependencies=()=>JSON.stringify([knowledgeDependency(home,'.noteption/projects.json'),knowledgeDependency(home,'.noteption/config.json'),knowledgeDependency(ctx.project.storageRoot,'.noteption/cheatsheet-links.json')]);
    const before=dependencies(),warnings=[],roots=rootsFor(ctx,{},warnings);
    if(warnings.length||!roots.length)return null;
    const recheckTrees=emptyKnowledgeTrees(roots);
    if(!ctx.project.projectPath)return null;
    const map=sourcePathMap(ctx.project.projectPath,{maxBytes:1200});
    if(!map||map.sourceProjectMap.indexedFiles<=3)return null;
    recheckTrees();
    const current=projectContext(input);
    if(current.wiki!==ctx.wiki||['id','projectPath','storageRoot','wikiRoot'].some(key=>current.project[key]!==ctx.project[key])||dependencies()!==before)return null;
    const result={engine:'empty-knowledge-source-map-v1',status:'MISS',answerVerified:false,results:[],roots:{...Object.fromEntries(roots.map(root=>[root.kind,root.root])),source:map.root},knowledgeScope:{state:'empty-indexed-scope',complete:true,indexedDocuments:0},sourceProjectMap:map.sourceProjectMap,sourceIndexKind:'paths-only'};
    return Buffer.byteLength(JSON.stringify(result))<=4096?result:null;
  }catch{return null;}
}

/** Unread locations for one registered source file; never original body evidence. */
export function inspectSource(input={}) {
  if(!input||typeof input!=='object'||Array.isArray(input))throw new Error('Source symbols require an options object');
  const allowed=new Set(['home','project','projectPath','file','budget']);
  for(const key of Object.keys(input))if(!allowed.has(key))throw new Error(`Unsupported symbols option: ${key}`);
  if(typeof input.file!=='string'||!input.file)throw new Error('Source symbols require an exact source file');
  if(input.project!==undefined&&input.projectPath!==undefined)throw new Error('Use project or projectPath, not both');
  const bounds=limits({...input,budget:input.budget??3000}),ctx=projectContext(input,false);
  if(!ctx.project.projectPath)throw new Error('No accessible registered source folder');
  const root=fs.realpathSync(ctx.project.projectPath);
  if(!fs.statSync(root).isDirectory())throw new Error('Source is not a directory');
  const index=sourceDocuments(root,input,textFile),doc=index.documents[0];
  if(index.documents.length!==1||index.truncated||index.warnings.length)throw new Error('Source file is unavailable or exceeds inspection limits');
  doc.hash=digest(doc.text);
  const map=sourceFileSymbols(doc,{maxBytes:bounds.budget});
  if(!map)throw new Error('Budget is too small for source symbol metadata; increase --budget');
  const result={engine:'source-symbol-locations-v1',root,...map};
  while(result.symbols.length&&Buffer.byteLength(JSON.stringify(result))>bounds.budget){result.symbols.pop();result.truncated=true;}
  bounded(result,bounds.budget);
  const file=guarded(root,doc.relative);
  if(file!==doc.path||digest(textFile(file))!==doc.hash)throw new Error('Source changed during symbol inspection; retry');
  const current=projectContext(input,false).project;
  if(['id','projectPath','storageRoot','wikiRoot'].some(key=>current[key]!==ctx.project[key]))throw new Error('Project registration changed during symbol inspection; retry');
  return result;
}

// Brand only errors created here; arbitrary thrown values cannot expose metadata.
const sourceRangeBudgetErrors=new WeakMap();
export function sourceRangeBudgetDetails(error) { return sourceRangeBudgetErrors.get(error); }

/** Exact bounded physical rows from a registered source snapshot. */
export function readSourceRange(input={}) {
  if(!input||typeof input!=='object'||Array.isArray(input))throw new Error('Invalid source read options');
  const allowed=new Set(['home','project','projectPath','file','start','end','expectedHash','budget','symbol','callees']);
  for(const key of Object.keys(input))if(!allowed.has(key))throw new Error('Unsupported source read option');
  if(input.symbol!==undefined)return readSourceSymbol(input);
  if(input.callees!==undefined)throw new Error('callees requires symbol mode');
  if(typeof input.file!=='string'||!input.file)throw new Error('Exact source file required');
  if(input.project!==undefined&&input.projectPath!==undefined)throw new Error('Ambiguous project selector');
  if(!Number.isSafeInteger(input.start)||!Number.isSafeInteger(input.end)||input.start<1||input.end<input.start||input.end-input.start>=200)throw new Error('Read requires 1 to 200 ordered physical rows');
  if(input.expectedHash!==undefined&&(typeof input.expectedHash!=='string'||!/^[a-f0-9]{64}$/.test(input.expectedHash)))throw new Error('Invalid expected hash');
  const bounds=limits(input),ctx=projectContext(input,false);
  if(!ctx.project.projectPath)throw new Error('No accessible registered source folder');
  const root=fs.realpathSync(ctx.project.projectPath);
  const index=sourceDocuments(root,input,textFile),doc=index.documents[0];
  if(index.documents.length!==1||index.truncated||index.warnings.length)throw new Error('Source file unavailable');
  doc.hash=digest(doc.text);
  if(input.expectedHash!==undefined&&input.expectedHash!==doc.hash)throw new Error('Source snapshot hash changed');
  const starts=[0];
  for(let i=0;i<doc.text.length;i++)if(doc.text[i]==='\n'&&i+1<doc.text.length)starts.push(i+1);
  if(!doc.text.length||input.end>starts.length)throw new Error('Source rows exceed file');
  const from=starts[input.start-1],to=starts[input.end]??doc.text.length;
  const result={answerVerified:false,ranked:false,lexicalMatch:false,engine:'source-range-v1',results:[originalEvidence({doc,heading:doc.relative,from,to,text:doc.text.slice(from,to),start:input.start,end:input.end},'numbered')]};
  const file=guarded(root,doc.relative);
  if(file!==doc.path||digest(textFile(file))!==doc.hash)throw new Error('Source changed during read');
  const current=projectContext(input,false).project;
  if(['id','projectPath','storageRoot','wikiRoot'].some(key=>current[key]!==ctx.project[key]))throw new Error('Project registration changed during read');
  const requiredBytes=Buffer.byteLength(JSON.stringify(result));
  if(requiredBytes>bounds.budget){
    const details=Object.freeze({code:'SOURCE_RANGE_BUDGET_EXCEEDED',budget:bounds.budget,requiredBytes,maxBudget:24000});
    const error=Object.assign(new Error('Requested source rows exceed the byte budget'),details);
    sourceRangeBudgetErrors.set(error,details);
    throw error;
  }
  return result;
}

/** Full exact callable plus optional bounded same-file candidates, never semantic closure. */
function readSourceSymbol(input){
  if(typeof input.symbol!=='string'||input.symbol.length>128||!/^[$A-Z_a-z][\w$]*$/.test(input.symbol))throw new Error('Symbol must be one simple ASCII identifier');
  if(input.start!==undefined||input.end!==undefined)throw new Error('Use symbol or rows, not both');
  if(input.file!==undefined&&(typeof input.file!=='string'||!input.file))throw new Error('Invalid exact source file');
  if(input.callees!==undefined&&typeof input.callees!=='boolean')throw new Error('callees must be a boolean');
  if(input.project!==undefined&&input.projectPath!==undefined)throw new Error('Ambiguous project selector');
  if(input.expectedHash!==undefined&&(typeof input.expectedHash!=='string'||!/^[a-f0-9]{64}$/.test(input.expectedHash)))throw new Error('Invalid expected hash');
  const bounds=limits(input),snapshot=sourceSymbolSnapshotStore({...input,home:input.home??os.homedir()},{projectContext,guarded}),{doc,candidate}=snapshot;
  if(input.expectedHash!==undefined&&input.expectedHash!==doc.hash)throw new Error('Source snapshot hash changed');
  const site=codeTopLevelCallableSite(doc,input.symbol);
  if(!site)throw new Error('No unique supported top-level callable');
  const row=offset=>doc.text.slice(0,offset).split('\n').length;
  const primary={doc,heading:input.symbol,from:site.from,to:site.to,text:doc.text.slice(site.from,site.to),start:row(site.from),end:row(site.to-1)};
  if(candidate&&(candidate.start!==primary.start||candidate.end!==primary.end))throw new Error('Prepared declaration differs from current syntax');
  const result={answerVerified:false,ranked:false,lexicalMatch:false,engine:'source-symbol-originals-v1',coverage:'unverified',binding:'unresolved-syntax-candidates',contextScope:'same-file-syntax-candidates',requirements:input.callees?['callee-context-incomplete']:[],truncated:false,results:[originalEvidence(primary,'numbered')]};
  if(input.callees){
    const context=sourceCallContext({documents:[doc],truncated:false,warnings:[]},[primary]);
    result.calleeSnapshots={ranked:false,lexicalMatch:false,binding:'unresolved-syntax-candidates',indexPartial:true,truncated:!!context?.truncated,results:(context?.chunks??[]).map(c=>originalEvidence(c,'numbered'))};
    result.truncated=!!context?.truncated;
    // External/dynamic bindings remain unknown even with no local omissions.
    while(result.calleeSnapshots.results.length&&Buffer.byteLength(JSON.stringify(result))>bounds.budget){result.calleeSnapshots.results.pop();result.calleeSnapshots.truncated=true;result.truncated=true;}
  }
  snapshot.verify();
  if(Buffer.byteLength(JSON.stringify(result))>bounds.budget)throw new Error('Full source declaration exceeds byte budget; increase budget or read exact rows');
  return result;
}

/** Returns original snapshots, not answers; no second model read is required. */
export function retrieveMemory(input) {
  if(input.callees!==undefined&&typeof input.callees!=='boolean')throw new Error('callees must be a boolean');
  if(input.callees===true&&(typeof input.file!=='string'||!input.file))throw new Error('callees requires an exact source file');
  const {args,facets}=retrievalRequest(input);
  const format=args.format===undefined?'json':args.format;
  if(!['json','numbered'].includes(format))throw new Error('Format must be json or numbered');
  if (typeof args.query !== 'string' || !args.query.trim() || args.query.length > MAX_ROUTED_QUERY_LENGTH) throw new Error(`Combined queries must be at most ${MAX_ROUTED_QUERY_LENGTH} UTF-16 code units`);
  const bounds=limits({...args,limit:args.limit??4}),ctx=projectContext(args,false),route=retrievalRoute(args);
  const result={answerVerified:false,...(format==='numbered'?{textFormat:'numbered'}:{}),requirements:evidenceRequirements(args.query),roots:{},...(facets.length>1?{facets:facets.map(f=>({id:f.id,returnedCandidates:0}))}:{}),status:'MISS',engine:'routed-navigation-v15',project:{id:ctx.project.id,name:ctx.project.name},route,checkedAt:new Date().toISOString(),evidence:'original-snapshot; lexical relevance is not answer verification',results:[],warnings:[],truncated:false,omittedByBudget:0};
  let source=null;
  if(route.selected!=='knowledge'){
    try{source=ctx.project.projectPath?fs.realpathSync(ctx.project.projectPath):null;if(source&&!fs.statSync(source).isDirectory())source=null;}
    catch(error){result.warnings.push(`Source unavailable: ${error.message}`);}
    if(!source){
      if(args.file||args.mode==='code'){result.status='UNAVAILABLE';result.warnings.push('No accessible registered source folder');return bounded(result,bounds.budget);}
      route.selected='knowledge';route.reason='source unavailable; knowledge-only fallback';
    }
  }
  const groups=[];let knowledgeIndex=null,sourceIndex=null,sourceMapCandidate=null,sourceSymbolCandidate=null;
  if(route.selected!=='knowledge'){
    const index=sourceDocuments(source,args,textFile);sourceIndex=index;result.warnings.push(...index.warnings);result.truncated ||= index.truncated;
    const chunks=index.documents.flatMap(doc=>{
      doc.hash=digest(doc.text);
      const syntax=codeContextChunks(doc,{query:args.query,symbol:args.symbol});
      const focused=args.callees===true&&args.file&&args.symbol?syntax.filter(chunk=>chunk.context?.relation==='declaration'&&chunk.context.symbol===args.symbol):[];
      return focused.length?focused:[...syntax,...sections(ctx,doc).map(chunk=>completeCodeChunk(chunk))];
    });
    result.roots.source=source;
    // Build from the existing index; admit only after originals are selected.
    if(args.projectMap===true&&!args.file&&bounds.budget>=1536){
      const mapBudget=Math.min(1536,Math.floor(bounds.budget/4));
      sourceMapCandidate=sourceProjectMap(index,{maxBytes:mapBudget});
      if(mapBudget>=808){
        const symbols=sourceSymbolMap(index,{maxBytes:Math.min(768,mapBudget-424)});
        if(symbols){
          const files=sourceProjectMap(index,{maxBytes:mapBudget-Buffer.byteLength(JSON.stringify(symbols))-40});
          const metadata={...(files?{sourceProjectMap:files}:{}),sourceSymbolMap:symbols};
          if(Buffer.byteLength(JSON.stringify(metadata))<=mapBudget){
            sourceMapCandidate=files;sourceSymbolCandidate=symbols;
          }
        }
      }
    }
    groups.push({kind:'code',chunks});
  }
  if(route.selected!=='code'){
    try{
      const context=projectContext(args),index=scan(context,args);knowledgeIndex=index;result.warnings.push(...index.warnings);result.truncated ||= index.truncated;
      for(const root of index.roots)result.roots[root.kind]=root.root;
      groups.push({kind:'knowledge',chunks:index.chunks});
    }catch(error){if(route.selected!=='mixed')throw error;result.warnings.push(`Knowledge unavailable: ${error.message}`);result.truncated=true;}
  }
  // A completed empty scan is a scope result, not spare-budget decoration.
  if(knowledgeIndex&&!knowledgeIndex.truncated&&!knowledgeIndex.warnings.length&&knowledgeIndex.roots.length&&!knowledgeIndex.documents.length){
    const knowledgeScope={state:'empty-indexed-scope',complete:true,indexedDocuments:0};
    if(Buffer.byteLength(JSON.stringify({...result,knowledgeScope}))<=bounds.budget)result.knowledgeScope=knowledgeScope;
  }
  const rankingCache=new WeakMap(),adjacentCache={terms:new Set(tokens(args.query)),neighbors:new WeakMap(),expanded:new WeakMap()};
  const pools=facets.map(facet=>{
    const preferred=facets.length>1?retrievalRoute({...args,query:facet.query}).preferred:route.preferred;
    const ordered=[...groups].sort((a,b)=>Number(b.kind===(preferred??'knowledge'))-Number(a.kind===(preferred??'knowledge')));
    const lists=ordered.map(group=>{
      const ranked=rankChunks(group.chunks,facet.query,group.kind==='code',true,rankingCache);
      let rows;
      if(group.kind==='code'&&ranked.length){
        // Source documentation and implementation share a root, not a role.
        const implementation=row=>evidenceRole(row.chunk)==='implementation';
        const first=implementation(ranked[0]);
        const roles=[first,!first].map(role=>diverseCandidates(ranked.filter(row=>implementation(row)===role)));
        rows=[];for(let i=0;i<Math.max(...roles.map(list=>list.length));i++)for(const list of roles)if(list[i])rows.push(list[i]);
      }else rows=diverseCandidates(ranked);
      return rows.map(({chunk,matched})=>({chunk,matched,code:group.kind==='code',facetId:facet.id}));
    });
    const pool=[];for(let i=0;i<Math.max(0,...lists.map(g=>g.length));i++)for(const list of lists)if(list[i])pool.push(list[i]);
    return pool;
  });
  const candidates=[];for(let i=0;i<Math.max(0,...pools.map(p=>p.length));i++)for(const pool of pools)if(pool[i])candidates.push(pool[i]);
  const maxResults=args.selection==='adaptive'?Math.min(bounds.limit,Math.max(2,facets.length)):bounds.limit;
  const evidenceChunks=new WeakMap(),evidenceSizes=new WeakMap();
  const guardContexts=new WeakMap();
  const guardContext=chunk=>{
    if(!guardContexts.has(chunk))guardContexts.set(chunk,chunk.doc.kind==='code'?codeGuardContext(chunk):null);
    return guardContexts.get(chunk);
  };
  const facetTerms=facets.map(f=>({id:f.id,terms:tokens(f.query)}));
  function annotate(chunk){
    const evidence=originalEvidence(chunk,format);
    evidenceChunks.set(evidence,chunk);
    if(facets.length>1){const words=new Set(tokens(chunk.text));evidence.facetIds=facetTerms.filter(f=>f.terms.some(t=>words.has(t))).map(f=>f.id);}
    return evidence;
  }
  function evidenceSize(chunk){
    if(!evidenceSizes.has(chunk))evidenceSizes.set(chunk,Buffer.byteLength(JSON.stringify(annotate(chunk))));
    return evidenceSizes.get(chunk);
  }
  const seen=new Set(),perFile=new Map(),ranges=new Map(),servedFacets=new Set(),servedKinds=new Set(),servedSourceRoles=new Set();let rejected=false,compactFallback=null;
  let pending=[];const promisedCandidates=new WeakSet(),protectedOriginals=new WeakSet(),coveredTerms=new Set();
  bounded(result,bounds.budget-80);
  for(const [candidateIndex,candidate]of candidates.entries()){
    let {chunk,code}=candidate;const original=chunk;
    pending=pending.filter(row=>row!==candidate&&candidates.indexOf(row)>candidateIndex&&!seen.has(row.chunk.text.trim())&&!(ranges.get(row.chunk.doc.path)??[]).some(r=>row.chunk.from<r.to&&row.chunk.to>r.from));
    let reserved=[...pending];const absorbed=[];
    if(result.results.length>=maxResults)break;
    if((ranges.get(chunk.doc.path)??[]).some(r=>chunk.from<r.to&&chunk.to>r.from))continue;
    if(!chunk.context){
      const otherKind=code?'knowledge':'code',currentBytes=Buffer.byteLength(JSON.stringify(result));
      const overlaps=(a,b)=>a.doc.path===b.doc.path&&a.from<b.to&&a.to>b.from;
      const contains=(a,b)=>a.doc.path===b.doc.path&&a.doc.hash===b.doc.hash&&a.from<=b.from&&a.to>=b.to;
      const fits=(proposal,plan=reserved)=>!plan.some(row=>overlaps(proposal,row.chunk)&&!contains(proposal,row.chunk))&&currentBytes+evidenceSize(proposal)+(result.results.length?1:0)+plan.filter(row=>!contains(proposal,row.chunk)).reduce((size,row)=>size+evidenceSize(row.chunk)+1,0)<=bounds.budget-80;
      const eligible=(row,index)=>{
        if(index<=candidateIndex||reserved.includes(row)||result.results.length+reserved.length+2>maxResults||seen.has(row.chunk.text.trim())||(ranges.get(row.chunk.doc.path)??[]).some(r=>row.chunk.from<r.to&&row.chunk.to>r.from))return false;
        const committed=[candidate,...reserved];
        if(committed.some(other=>overlaps(other.chunk,row.chunk)||other.chunk.text.trim()===row.chunk.text.trim()))return false;
        const counts=new Map(perFile),served=new Set(servedFacets);
        for(const item of [...committed,row]){
          const count=counts.get(item.chunk.doc.path)??0;
          if(count>=2&&(facets.length===1||served.has(item.facetId)))return false;
          counts.set(item.chunk.doc.path,count+1);served.add(item.facetId);
        }
        return fits(original,[...reserved,row]);
      };
      const sourceRole=evidenceRole(chunk)==='implementation';
      const needsPool=route.selected==='mixed'&&!servedKinds.has(otherKind)&&!reserved.some(row=>row.code!==code);
      const needsRole=code&&!servedSourceRoles.has(!sourceRole)&&!reserved.some(row=>row.code&&(evidenceRole(row.chunk)==='implementation')!==sourceRole);
      const pair=candidates.find((row,index)=>((needsPool&&row.code!==code)||(needsRole&&row.code&&(evidenceRole(row.chunk)==='implementation')!==sourceRole))&&row.chunk.doc.path!==chunk.doc.path&&row.chunk.doc.hash!==chunk.doc.hash&&eligible(row,index));
      if(pair)reserved.push(pair);
      const covered=new Set(coveredTerms),served=new Set(servedFacets);
      for(const row of [candidate,...reserved]){tokens(row.chunk.text,true).forEach(term=>covered.add(term));served.add(row.facetId);}
      const novel=candidates.find((row,index)=>(!served.has(row.facetId)||row.matched.some(term=>!covered.has(term)))&&eligible(row,index));
      if(novel)reserved.push(novel);
      // Reserve the first pair that can actually fit, even when a higher ranked
      // candidate is too large. Optional expansion cannot consume that space.
      const document=smallKnowledgeDocument(chunk);
      if(document&&fits(document))chunk=document;
      else{
        const adjacent=adjacentEvidence(chunk,args.query,adjacentCache);
        const contextual=verificationContext(adjacent)?.proposal;
        chunk=contextual&&fits(contextual)?contextual:fits(adjacent)?adjacent:original;
      }
      for(const row of reserved)if(contains(chunk,row.chunk))absorbed.push(row);
      reserved=reserved.filter(row=>!absorbed.includes(row));
    }
    if((ranges.get(chunk.doc.path)??[]).some(r=>chunk.from<r.to&&chunk.to>r.from))continue;
    const normalized=chunk.text.trim();if(seen.has(normalized))continue;
    // Track the requesting pool, not common-word matches in the returned text.
    if((perFile.get(chunk.doc.path)??0)>=2&&(facets.length===1||servedFacets.has(candidate.facetId)))continue;
    // Facet annotations can only add bytes. Avoid computing them for an excerpt
    // whose original fields already exceed the remaining shared budget.
    if(result.results.length&&Buffer.byteLength(JSON.stringify({...result,results:[...result.results,originalEvidence(chunk,format)]}))>bounds.budget-80){result.omittedByBudget++;continue;}
    const evidence=annotate(chunk);
    result.results.push(evidence);
    if(Buffer.byteLength(JSON.stringify(result))>bounds.budget-80){result.results.pop();result.omittedByBudget++;
      if(!result.results.length&&!compactFallback){
        try{
          const probe={...result,requirements:[...result.requirements],results:[annotate(original)],warnings:[...result.warnings]};
          markIncompleteVerification(probe,[original]);
          bounded(probe,bounds.budget-16);compactFallback={chunk:original,code};
        }catch{/* Even the original excerpt cannot fit this budget. */}
      }
      continue;}
    // Revalidate only evidence that fits and can actually be returned.
    try{
      const file=guarded(code?source:chunk.doc.root,chunk.doc.relative);
      if(file!==chunk.doc.path||digest(textFile(file))!==chunk.doc.hash){result.results.pop();result.warnings.push('Source changed during retrieval; retry the focused query');result.truncated=true;rejected=true;continue;}
    }catch(error){result.results.pop();result.warnings.push(`Evidence unavailable: ${error.message}`);result.truncated=true;rejected=true;continue;}
    if(promisedCandidates.has(candidate)||absorbed.length)protectedOriginals.add(evidence);
    for(const row of absorbed)servedFacets.add(row.facetId);
    tokens(chunk.text,true).forEach(term=>coveredTerms.add(term));
    servedFacets.add(candidate.facetId);servedKinds.add(code?'code':'knowledge');if(code)servedSourceRoles.add(evidenceRole(chunk)==='implementation');
    seen.add(normalized);perFile.set(chunk.doc.path,(perFile.get(chunk.doc.path)??0)+1);
    ranges.set(chunk.doc.path,[...(ranges.get(chunk.doc.path)??[]),{from:chunk.from,to:chunk.to}]);
    // Keep promised originals ahead of candidates that could spend their bytes.
    pending=reserved;
    for(let i=0;i<reserved.length;i++){
      const row=reserved[i];promisedCandidates.add(row);
      const next=candidates.indexOf(row,candidateIndex+1);
      if(next!==candidateIndex+1+i){candidates.splice(next,1);candidates.splice(candidateIndex+1+i,0,row);}
    }
  }
  if(!result.results.length&&compactFallback){
    const {chunk,code}=compactFallback;
    try{
      const file=guarded(code?source:chunk.doc.root,chunk.doc.relative);
      if(file!==chunk.doc.path||digest(textFile(file))!==chunk.doc.hash)throw new Error('Source changed during compact fallback; retry');
      result.results.push(annotate(chunk));result.truncated=true;
    }catch(error){result.warnings.push(String(error.message));rejected=true;result.truncated=true;}
  }
  // The explicit map may replace unreserved trailing source references, never the first
  // original, an implementation, or project knowledge. Failed proposals change nothing.
  if(sourceMapCandidate||sourceSymbolCandidate){
    const originals=[...result.results];
    const proposal=()=>({...result,results:originals,omittedByBudget:result.omittedByBudget+result.results.length-originals.length,...(sourceMapCandidate?{sourceProjectMap:sourceMapCandidate}:{}),...(sourceSymbolCandidate?{sourceSymbolMap:sourceSymbolCandidate}:{})});
    while(Buffer.byteLength(JSON.stringify(proposal()))>bounds.budget-256){
      let removable=-1;
      for(let i=originals.length-1;i>0;i--)if(originals[i].rootId==='source'&&originals[i].role==='reference'&&!protectedOriginals.has(originals[i])){removable=i;break;}
      if(removable<0)break;
      originals.splice(removable,1);
    }
    if(Buffer.byteLength(JSON.stringify(proposal()))<=bounds.budget-256){
      // Recheck locator rows only when the complete metadata proposal fits.
      for(const entry of sourceSymbolCandidate?.files??[]){
        const doc=sourceIndex.documents.find(doc=>doc.relative===entry.file),file=guarded(source,entry.file);
        if(!doc||digest(textFile(file))!==doc.hash)throw new Error('Symbol map source changed; retry');
      }
      result.omittedByBudget+=result.results.length-originals.length;
      result.results=originals;if(sourceMapCandidate)result.sourceProjectMap=sourceMapCandidate;if(sourceSymbolCandidate)result.sourceSymbolMap=sourceSymbolCandidate;
    }
  }
  // Recover control prefixes only after ranking; keep every selected original.
  for(let index=0;index<result.results.length;index++){
    const original=result.results[index],chunk=evidenceChunks.get(original),proposal=chunk&&guardContext(chunk)?.proposal;
    if(!proposal||(proposal.from===chunk.from&&proposal.to===chunk.to))continue;
    if(result.results.some((entry,i)=>i!==index&&entry.path===original.path&&proposal.from<entry.offsets.to&&proposal.to>entry.offsets.from))continue;
    const expanded=originalEvidence(proposal,format);
    if(original.facetIds)expanded.facetIds=[...original.facetIds];
    const originals=[...result.results];originals[index]=expanded;
    if(Buffer.byteLength(JSON.stringify({...result,results:originals}))<=bounds.budget-160){
      result.results=originals;evidenceChunks.set(expanded,proposal);if(protectedOriginals.has(original))protectedOriginals.add(expanded);
    }
  }
  const selectedChunks=result.results.map(e=>evidenceChunks.get(e)).filter(Boolean);
  const missingVerification=markIncompleteVerification(result,selectedChunks);
  const missingGuards=missingVerificationRanges(selectedChunks,guardContext);
  if(missingGuards.length){
    if(!result.requirements.includes('code-guard-context-incomplete'))result.requirements.push('code-guard-context-incomplete');
    result.truncated=true;
  }
  if(result.facets)for(const facet of result.facets)facet.returnedCandidates=result.results.filter(e=>e.facetIds?.includes(facet.id)).length;
  result.status=result.results.length?'MATCH':rejected?'STALE':result.omittedByBudget?'BUDGET':'MISS';
  if(result.status==='MISS'){
    const navigation=knowledgeNavigation(knowledgeIndex,result,bounds.budget,args.query,ctx.project.storageRoot);
    if(navigation)result.knowledgeNavigation=navigation;
    if(route.selected==='knowledge'||route.preferred==='knowledge'){
      const selected=navigationSnapshotCandidates(knowledgeIndex,navigation,args.query);
      if(selected){
        const snapshots=navigationOriginals(selected,format);
        if(Buffer.byteLength(JSON.stringify({...result,navigationSnapshots:snapshots}))<=bounds.budget){
          try{
            for(const doc of selected.documents){
              const file=guarded(doc.root,doc.relative);
              if(file!==doc.path||digest(textFile(file))!==doc.hash)throw new Error('Navigation original changed; retry the focused query');
            }
            result.navigationSnapshots=snapshots;
          }catch(error){result.status='STALE';result.truncated=true;result.warnings.push(`Navigation evidence unavailable: ${error.message}`);}
        }
      }
    }
  }
  // Optional syntax hints use spare bytes only; never displace original evidence.
  for(const evidence of result.results){
    const chunk=evidenceChunks.get(evidence);
    if(chunk?.doc.kind!=='code')continue;
    const inventory=controlEvidence(chunk);
    const labels=[...new Set((inventory?.controls??[]).filter(c=>c.label&&!c.dynamic).map(c=>c.label))];
    for(const label of labels){
      evidence.staticControlLabels??=[];
      evidence.staticControlLabels.push(label);
      if(Buffer.byteLength(JSON.stringify(result))>bounds.budget){
        evidence.staticControlLabels.pop();
        if(!evidence.staticControlLabels.length)delete evidence.staticControlLabels;
      }
    }
  }
  if(args.scope!=='cheatsheet'){
    const navigation=sourceNavigation(source??ctx.project.projectPath);
    if(navigation&&Buffer.byteLength(JSON.stringify({...result,sourceNavigation:navigation}))<=bounds.budget)result.sourceNavigation=navigation;
  }
  appendContextNavigation(result,[...missingVerification,...missingGuards],bounds.budget);
  // Keep ranked evidence and existing navigation first. Optional role hints use
  // spare bytes only, without claiming another lexical match or completed facet.
  const navigationChunks=result.results.map(e=>evidenceChunks.get(e)).filter(Boolean);
  if(result.status==='MATCH'&&(route.selected==='knowledge'||route.selected==='mixed'||route.preferred==='knowledge')&&missingNavigationRoles(navigationChunks,args.query).length){
    const navigation=knowledgeNavigation(knowledgeIndex,result,bounds.budget,args.query,ctx.project.storageRoot);
    if(navigation)result.knowledgeNavigation=navigation;
  }
  // Helper traversal is a separate explicit request, never a side effect of maps.
  if(args.callees===true&&source&&sourceIndex?.documents.length&&['MATCH','MISS'].includes(result.status)){
    try{
      const index=sourceDocuments(source,{...args,file:undefined},textFile);
      for(const doc of index.documents)doc.hash=digest(doc.text);
      result.truncated ||= index.truncated||index.warnings.length>0;
      let focus=result.results.map(e=>evidenceChunks.get(e)).filter(chunk=>chunk?.doc.kind==='code');
      if(args.symbol){
        focus=sourceIndex.documents.flatMap(doc=>{
          const sites=codeDeclarationSites(doc,[args.symbol]);
          if(sites.length!==1||!sites[0].callable)return [];
          const {from,to}=sites[0];return [{doc,from,to,text:doc.text.slice(from,to)}];
        });
      }
      const contextFocus=focus;
      if(!args.symbol&&!focus.length)focus=sourceIndex.documents.map(doc=>({doc,from:0,to:doc.text.length,text:doc.text}));
      const candidate=sourceCallLinks(index,focus);
      if(candidate){
        const navigation={...candidate,links:[...candidate.links]};
        while(navigation.links.length&&(Buffer.byteLength(JSON.stringify({...result,calleeNavigation:navigation}))>bounds.budget||Buffer.byteLength(JSON.stringify(navigation))>1024)){
          navigation.links.pop();navigation.omittedByBudget=candidate.links.length-navigation.links.length;
        }
        if(navigation.links.length){
          const checked=new Map(sourceIndex.documents.map(doc=>[doc.relative,doc.hash]));
          for(const link of navigation.links)checked.set(link.to.file,link.to.hash);
          for(const [relative,hash]of checked)if(digest(textFile(guarded(source,relative)))!==hash)throw new Error('Callee navigation source changed; retry the focused request');
          result.calleeNavigation=navigation;
        }
      }
      const context=contextFocus.length?sourceCallContext(index,contextFocus):null;
      if(context){
        const {chunks,...details}=context,snapshots={...details,results:[]};
        const {calleeNavigation:unreadCalls,...bodyBase}=result;
        const existing=[...result.results,...(result.navigationSnapshots?.results??[])];
        let omitted=false;
        for(const chunk of chunks){
          if(existing.some(e=>e.path===chunk.doc.path&&e.hash===chunk.doc.hash&&e.offsets?.from<=chunk.from&&e.offsets?.to>=chunk.to))continue;
          const evidence=originalEvidence(chunk,format),next={...snapshots,results:[...snapshots.results,evidence]};
          if(Buffer.byteLength(JSON.stringify({...bodyBase,calleeSnapshots:next}))>bounds.budget){omitted=true;continue;}
          snapshots.results.push(evidence);
        }
        snapshots.truncated ||= omitted;
        if(snapshots.results.length){
          const checkedBodies=new Map();
          for(const evidence of [...contextFocus.map(chunk=>({path:chunk.doc.path,relativePath:chunk.doc.relative,hash:chunk.doc.hash})),...snapshots.results]){
            if(checkedBodies.has(evidence.path)){
              if(checkedBodies.get(evidence.path)!==evidence.hash)throw new Error('Conflicting callee context snapshots');
              continue;
            }
            const file=guarded(source,evidence.relativePath);
            if(file!==evidence.path||digest(textFile(file))!==evidence.hash)throw new Error('Callee context source changed; retry the focused request');
            checkedBodies.set(file,evidence.hash);
          }
          result.calleeSnapshots=snapshots;
          if(Buffer.byteLength(JSON.stringify(result))>bounds.budget)delete result.calleeNavigation;
        }
        if(context.truncated||omitted){
          result.truncated=true;
          const requirements=[...result.requirements,'callee-context-incomplete'];
          if(Buffer.byteLength(JSON.stringify({...result,requirements}))<=bounds.budget)result.requirements=requirements;
        }
      }
    }catch(error){
      result.truncated=true;
      const warnings=[...result.warnings,`Callee navigation unavailable: ${error.message}`];
      if(Buffer.byteLength(JSON.stringify({...result,warnings}))<=bounds.budget)result.warnings=warnings;
    }
  }
  if(args.file&&route.selected==='mixed'){
    const selected=sourceIndex?.documents.find(doc=>doc.path===path.resolve(source,args.file));
    const navigation=sourceKnowledgeNavigation(knowledgeIndex,selected,result,bounds.budget);
    if(navigation)result.sourceKnowledgeNavigation=navigation;
  }
  const current=projectContext(args,false).project;
  if(['id','projectPath','storageRoot','wikiRoot'].some(key=>current[key]!==ctx.project[key]))throw new Error('Project registration changed during retrieval; retry');
  result.checkedAt=new Date().toISOString();
  return bounded(result,bounds.budget);
}

/** Explicit profile-bound, body-free prepared navigation. */
export function buildPreparedNavigation(input={}) { return buildPreparedNavigationStore(input,{projectContext,guarded,textFile}); }
export function lookupPreparedNavigation(input={}) { return lookupPreparedNavigationStore(input,{projectContext,guarded,textFile}); }
