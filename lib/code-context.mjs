import { rustStructure } from './rust-context.mjs';
import { createRequire } from 'node:module';
const require=createRequire(import.meta.url);
let compiler;
const cache=new WeakMap();
const supported=/\.(?:[cm]?[jt]sx?|rs)$/i;
function structure(doc) {
  if(cache.get(doc)?.text===doc.text)return cache.get(doc).parsed;
  let parsed;
  if(/\.rs$/i.test(doc.relative)){
    parsed=rustStructure(doc);cache.set(doc,{text:doc.text,parsed});return parsed;
  }
  try {
    const ts=compiler??=require('typescript');
    const file=ts.createSourceFile(doc.relative,doc.text,ts.ScriptTarget.Latest,true);
    if(file.parseDiagnostics.length){cache.set(doc,{text:doc.text,parsed:null});return null;}
    const spans=[],refs=[],controls=[],templates=[],stack=[file];let count=0;
    function name(node){
      if(node.name&&ts.isIdentifier(node.name))return node.name.text;
      if((ts.isArrowFunction(node)||ts.isFunctionExpression(node))&&ts.isVariableDeclaration(node.parent)&&ts.isIdentifier(node.parent.name))return node.parent.name.text;
      return null;
    }
    function owner(node){
      let p=node.parent;const parts=[];
      while(p&&!ts.isSourceFile(p)){
        if(ts.isFunctionLike(p)&&name(p))parts.unshift(name(p));
        if(ts.isClassDeclaration(p)&&p.name)parts.unshift(p.name.text);
        p=p.parent;
      }
      return parts.join('.')||null;
    }
    function range(node){return {from:node.getStart(file),to:node.end};}
    while(stack.length){
      if(++count>50000){cache.set(doc,{text:doc.text,parsed:null});return null;}
      const node=stack.pop();
      if(ts.isTemplateExpression(node)||ts.isNoSubstitutionTemplateLiteral(node)){
        const expressions=[];let previous=node.head;
        for(const span of node.templateSpans??[]){expressions.push({from:previous.end-2,to:span.literal.getStart(file)+1});previous=span.literal;}
        templates.push({...range(node),expressions});
      }
      const callable=ts.isFunctionDeclaration(node)||ts.isMethodDeclaration(node)||ts.isArrowFunction(node)||ts.isFunctionExpression(node)||ts.isGetAccessor(node)||ts.isSetAccessor(node);
      if(callable&&name(node)){
        let declaration=node;
        if((ts.isArrowFunction(node)||ts.isFunctionExpression(node))&&ts.isVariableDeclaration(node.parent)){
          declaration=node.parent;
          if(ts.isVariableDeclarationList(declaration.parent)&&ts.isVariableStatement(declaration.parent.parent))declaration=declaration.parent.parent;
        }
        spans.push({...range(declaration),name:name(node),owner:owner(node),relation:'declaration',callable:true,node});
      }else if((ts.isVariableDeclaration(node)||ts.isPropertyDeclaration(node))&&node.name&&ts.isIdentifier(node.name)&&!(node.initializer&&(ts.isArrowFunction(node.initializer)||ts.isFunctionExpression(node.initializer)))){
        spans.push({...range(node),name:node.name.text,owner:owner(node),relation:'declaration',node});
      }
      if(ts.isJsxElement(node)||ts.isJsxSelfClosingElement(node)){
        const opening=ts.isJsxElement(node)?node.openingElement:node;
        const tag=opening.tagName.getText(file);
        if(['button','input','select','textarea','a'].includes(tag)){
          let opaque=false,namedFunctions=0,ancestors=0;
          for(let parent=node.parent;parent;parent=parent.parent){
            if(++ancestors>64){opaque=true;break;}
            if(ts.isFunctionLike(parent)&&name(parent))namedFunctions++;
            if(ts.isJsxElement(parent)&&! /^[a-z][a-z0-9]*$/.test(parent.openingElement.tagName.getText(file)))opaque=true;
          }
          if(!opaque){
            const value={...range(node),tag,owner:owner(node),namedFunctions};
            const attributes=opening.attributes.properties;
            const labels=attributes.filter(a=>ts.isJsxAttribute(a)&&a.name.getText(file)==='aria-label');
            const aria=labels[0];
            if(attributes.some(a=>ts.isJsxSpreadAttribute(a))||labels.length>1)value.dynamic=true;
            else if(aria&&aria.initializer&&ts.isStringLiteral(aria.initializer)){
              value.label=aria.initializer.getText(file).slice(1,-1);
            }else if(aria){value.dynamic=true;}
            else if(ts.isJsxElement(node)){
              const children=node.children.filter(child=>!ts.isJsxText(child)||doc.text.slice(child.pos,child.end).trim());
              if(children.length===1&&ts.isJsxText(children[0]))value.label=doc.text.slice(children[0].pos,children[0].end).trim();
              if(children.some(child=>ts.isJsxExpression(child)&&child.expression))value.dynamic=true;
            }
            controls.push(value);
          }
        }
      }
      if(ts.isIdentifier(node)&&!(node.parent.name===node&&(ts.isDeclaration(node.parent)||ts.isPropertyAssignment(node.parent)))){
        let expression=node;
        if(ts.isPropertyAccessExpression(node.parent)&&node.parent.name===node)expression=node.parent;
        const call=ts.isCallExpression(expression.parent)&&expression.parent.expression===expression;
        refs.push({...range(call?expression.parent:node),name:node.text,owner:owner(node),relation:call?'call':'reference',node});
      }
      ts.forEachChild(node,child=>{stack.push(child);});
    }
    parsed={spans,refs,templates,controls:controls.sort((a,b)=>a.from-b.from),analysis:'typescript-syntax',file};
  }catch{cache.set(doc,{text:doc.text,parsed:null});return null;}
  cache.set(doc,{text:doc.text,parsed});return parsed;
}
function clipped(doc,from,to,focus,maxBytes){
  let text=doc.text.slice(from,to);
  if(Buffer.byteLength(text)<=maxBytes)return {from,to,text,complete:true};
  const fullEnd=to;from=Math.max(from,doc.text.lastIndexOf('\n',focus-1)+1);to=from;let bytes=0;
  for(const char of doc.text.slice(from,fullEnd)){const size=Buffer.byteLength(char);if(bytes+size>maxBytes)break;bytes+=size;to+=char.length;}
  const newline=doc.text.lastIndexOf('\n',to-1);if(newline>from+80)to=newline+1;
  return {from,to,text:doc.text.slice(from,to),complete:false};
}
/** Template-owned excerpts may contain interpolations; this is syntax, not evaluated content. */
export function codeTemplateContent(chunk) {
  const {doc,from,to,text}=chunk??{};
  if(!doc||typeof doc.relative!=='string'||! /\.(?:[cm]?[jt]sx?)$/i.test(doc.relative)||typeof doc.text!=='string'||!Number.isSafeInteger(from)||!Number.isSafeInteger(to)||from<0||to<=from||to>doc.text.length||text!==doc.text.slice(from,to))return false;
  const index=structure(doc);
  return !!index?.templates?.some(template=>template.from<=from&&to<=template.to&&!template.expressions.some(expression=>expression.from<=from&&to<=expression.to));
}

export function codeContextChunks(doc,{query,symbol,maxBytes=1800}={}) {
  if(!supported.test(doc.relative))return [];
  if(!Number.isInteger(maxBytes)||maxBytes<128||maxBytes>4096)throw new Error('Context budget must be 128..4096 bytes');
  if(symbol&&!/^[$A-Z_a-z][\w$]*$/.test(symbol))throw new Error('Symbol must be a simple identifier');
  const words=symbol?[symbol]:query?.match(/[A-Za-z_$][\w$]*/g)??[];
  const generic=new Set('function code source implementation declaration reference call where how what is are the and or return export const let'.split(' '));
  const names=new Set(words.filter(x=>x.length>1&&!generic.has(x.toLowerCase())).slice(0,32).map(x=>x.toLowerCase()));
  if(!names.size||![...names].some(n=>doc.text.toLowerCase().includes(n)))return [];
  const index=structure(doc);if(!index)return [];
  const chunks=[];
  for(const match of [...index.spans,...index.refs]){
    if(!names.has(match.name.toLowerCase())||(symbol&&symbol!==match.name))continue;
    const enclosing=index.spans.filter(s=>s.callable&&s.node!==match.node&&s.from<=match.from&&s.to>=match.to).sort((a,b)=>(a.to-a.from)-(b.to-b.from))[0];
    const full=match.callable?match:enclosing??match;
    const range=clipped(doc,full.from,full.to,match.from,maxBytes);
    chunks.push({doc,...range,heading:match.name,start:doc.text.slice(0,range.from).split('\n').length,end:doc.text.slice(0,range.to-1).split('\n').length,context:{analysis:index.analysis,relation:match.relation,symbol:match.name,owner:match.owner,start:doc.text.slice(0,full.from).split('\n').length,end:doc.text.slice(0,full.to-1).split('\n').length,complete:range.complete,resolution:'syntactic; imports, types and shadowing are not resolved'}});
    if(chunks.length>=100)break;
  }
  return chunks;
}

export function completeCodeChunk(chunk, maxBytes=1800) {
  const {doc}=chunk;
  if(!supported.test(doc.relative)||chunk.context)return chunk;
  const index=structure(doc);if(!index)return chunk;
  const boundaries=[chunk.from,chunk.to-1].map(position=>index.spans
    .filter(s=>s.callable&&s.from<=position&&position<s.to)
    .sort((a,b)=>(a.to-a.from)-(b.to-b.from))[0]).filter(Boolean);
  if(!boundaries.length)return chunk;
  const from=Math.min(chunk.from,...boundaries.map(s=>s.from));
  const to=Math.max(chunk.to,...boundaries.map(s=>s.to));
  if(from===chunk.from&&to===chunk.to)return chunk;
  const text=doc.text.slice(from,to);
  if(Buffer.byteLength(text)>maxBytes)return chunk;
  const start=doc.text.slice(0,from).split('\n').length,end=doc.text.slice(0,to-1).split('\n').length;
  return {...chunk,from,to,text,start,end,context:{analysis:index.analysis,relation:'scope',symbols:[...new Set(boundaries.map(s=>s.name))],start,end,complete:true,resolution:'syntax boundaries only; imports, types and shadowing are not resolved'}};
}


/** Static JSX hints from the returned snapshot only; never a rendered UI claim. */
export function controlEvidence(chunk) {
  const {doc,from,to}=chunk;
  if(!/\.[jt]sx$/i.test(doc.relative)||!Number.isInteger(from)||!Number.isInteger(to)||from<0||to<=from||to>doc.text.length)return null;
  const index=structure(doc);if(!index?.controls?.length)return null;
  const enclosing=index.spans.filter(s=>s.callable&&s.from<=from&&to<=s.to).sort((a,b)=>(a.to-a.from)-(b.to-b.from))[0];
  const selectedOwner=enclosing?(enclosing.owner?enclosing.owner+'.':'')+enclosing.name:null;
  const controls=[],value={analysis:'typescript-syntax',controls,truncated:false};
  for(const control of index.controls){
    if(control.from<from||control.to>to)continue;
    if(selectedOwner?control.owner!==selectedOwner:control.namedFunctions>1)continue;
    if(controls.length>=8){value.truncated=true;break;}
    const candidate={tag:control.tag,from:control.from,to:control.to,...(control.label?{label:control.label}:{}),...(control.dynamic?{dynamic:true}:{})};
    controls.push(candidate);
    if(Buffer.byteLength(JSON.stringify(value))>384){controls.pop();value.truncated=true;}
  }
  return controls.length?value:null;
}

/** Partial syntax inventory only; no imports, types, shadow bindings or runtime resolution. */
export function codeDeclarationSites(doc, namesArray,{topLevelOnly=false}={}) {
  if(!Array.isArray(namesArray)||namesArray.length<1||namesArray.length>32||namesArray.some(name=>typeof name!=='string'||name.length>128||!/^[$A-Z_a-z][\w$]*$/.test(name)))throw new Error('Declaration names must be 1..32 simple ASCII identifiers of at most 128 characters');
  if(typeof topLevelOnly!=='boolean')throw new Error('topLevelOnly must be a boolean');
  if(!doc||typeof doc.relative!=='string'||typeof doc.text!=='string'||!supported.test(doc.relative))return [];
  const index=structure(doc);if(!index)return [];
  const names=new Set(namesArray),sites=[],seen=new Map();
  for(const span of index.spans){
    if(!names.has(span.name)||(topLevelOnly&&span.owner!=null))continue;
    let ranges=seen.get(span.name);
    if(!ranges){ranges=new Set();seen.set(span.name,ranges);}
    const key=`${span.from}:${span.to}`;
    if(ranges.size>=2||ranges.has(key))continue;
    ranges.add(key);
    sites.push({name:span.name,from:span.from,to:span.to,owner:span.owner??null,callable:!!span.callable});
  }
  return sites;
}

/** Exact SourceFile-level callable; unlike owner hints, excludes blocks/objects/modules. */
export function codeTopLevelCallableSite(doc,name){
  const sites=codeDeclarationSites(doc,[name]);
  if(sites.length!==1||sites[0].owner!==null||!sites[0].callable)return null;
  const site=sites[0],index=structure(doc);
  const span=index?.spans.find(s=>s.name===name&&s.from===site.from&&s.to===site.to);
  if(!span)return null;
  const node=span.node;
  if(index.analysis==='typescript-syntax'){
    const ts=compiler;let declaration=node;
    if(ts.isArrowFunction(node)||ts.isFunctionExpression(node)){
      if(!ts.isVariableDeclaration(node.parent)||!ts.isVariableDeclarationList(node.parent.parent)||!ts.isVariableStatement(node.parent.parent.parent))return null;
      declaration=node.parent.parent.parent;
    }else if(!ts.isFunctionDeclaration(node))return null;
    if(!ts.isSourceFile(declaration.parent))return null;
  }else if(index.analysis==='lezer-rust-syntax'){
    if(node.name!=='FunctionItem'||node.parent?.name!=='SourceFile')return null;
  }else return null;
  return site;
}

/** Full file-level scalar statement; never evaluate its initializer or binding. */
export function codeTopLevelScalarSite(doc,name){
  const sites=codeDeclarationSites(doc,[name]);
  if(sites.length!==1||sites[0].owner!==null||sites[0].callable)return null;
  const site=sites[0],index=structure(doc);
  const node=index?.spans.find(s=>s.name===name&&s.from===site.from&&s.to===site.to)?.node;
  if(!node)return null;
  if(index.analysis==='typescript-syntax'){
    const ts=compiler;
    if(!ts.isVariableDeclaration(node)||!ts.isVariableDeclarationList(node.parent))return null;
    const statement=node.parent.parent;
    if(!ts.isVariableStatement(statement)||!ts.isSourceFile(statement.parent))return null;
    return {...site,from:statement.getStart(index.file),to:statement.end};
  }
  if(index.analysis==='lezer-rust-syntax'&&['ConstItem','StaticItem'].includes(node.name)){
    let declaration=node;
    if(node.parent?.name==='AttributeItem'){
      declaration=node.parent;let items=0;
      for(let child=declaration.firstChild;child;child=child.nextSibling){
        if(['Attribute','LineComment','BlockComment'].includes(child.name))continue;
        if(child.name!==node.name||child.from!==node.from||child.to!==node.to)return null;
        items++;
      }
      if(items!==1)return null;
      const pending=[declaration];let visited=0;
      while(pending.length){
        const child=pending.pop();if(++visited>50000||child.type.isError)return null;
        for(let nested=child.firstChild;nested;nested=nested.nextSibling)pending.push(nested);
      }
    }
    if(declaration.parent?.name==='SourceFile')return {...site,from:declaration.from,to:declaration.to};
  }
  return null;
}

/** Bounded syntax occurrences only; imports, types and shadow bindings are unresolved. */
export function codeCallSites(doc,{from=0,to=typeof doc?.text==='string'?doc.text.length:0,maxCalls=12}={}) {
  if(!Number.isInteger(maxCalls)||maxCalls<1||maxCalls>32)throw new Error('Maximum calls must be 1..32');
  if(!Number.isInteger(from)||!Number.isInteger(to)||from<0||to<from)throw new Error('Call range bounds must be ordered nonnegative integers');
  if(!doc||typeof doc.relative!=='string'||typeof doc.text!=='string')return [];
  if(to>doc.text.length)throw new Error('Call range bounds exceed the source text');
  if(!supported.test(doc.relative))return [];
  const index=structure(doc);if(!index)return [];
  return index.refs.filter(ref=>{
    if(ref.relation!=='call'||ref.from<from||ref.to>to||ref.name.length>128||!/^[$A-Z_a-z][\w$]*$/.test(ref.name))return false;
    if(index.analysis==='typescript-syntax'){
      const call=ref.node.parent;
      return call&&compiler.isCallExpression(call)&&call.expression===ref.node&&doc.text.slice(ref.node.getStart(),ref.node.end)===ref.name;
    }
    if(index.analysis==='lezer-rust-syntax'){
      let callee=ref.node.firstChild;
      if(callee?.name==='GenericFunction')callee=callee.firstChild;
      return callee?.name==='Identifier'&&doc.text.slice(callee.from,callee.to)===ref.name;
    }
    return false;
  }).sort((a,b)=>a.from-b.from||a.to-b.to).slice(0,maxCalls)
    .map(ref=>({name:ref.name,from:ref.from,to:ref.to,owner:ref.owner??null,analysis:index.analysis}));
}

/** Bounded file-level callable syntax, not an export resolver or coverage proof. */
export function codeCallableSites(doc,{maxSites=64,includeNested=false}={}) {
  if(!Number.isInteger(maxSites)||maxSites<1||maxSites>256)throw new Error('Maximum callable sites must be 1..256');
  if(typeof includeNested!=='boolean')throw new Error('includeNested must be a boolean');
  if(!doc||typeof doc.relative!=='string'||typeof doc.text!=='string'||!supported.test(doc.relative))return [];
  const index=structure(doc);if(!index)return [];
  const sites=[],seen=new Set();
  for(const span of index.spans){
    if(!span.callable||(!includeNested&&span.owner!=null))continue;
    let name=span.name,visible=false,order=span.from;
    if(includeNested){
      const owner=span.owner??null;
      if(owner!==null&&(typeof owner!=='string'||owner.length>256||/[\x00-\x1f\x7f]/.test(owner)))continue;
      if(typeof name!=='string'||name.length>128||!/^[$A-Z_a-z][\w$]*$/.test(name))continue;
      if(index.analysis==='typescript-syntax'){
        const ts=compiler,node=span.node;let declaration=node;
        if((ts.isArrowFunction(node)||ts.isFunctionExpression(node))&&ts.isVariableDeclaration(node.parent)){
          const statement=node.parent.parent?.parent;
          if(ts.isVariableStatement(statement))declaration=statement;
        }
        visible=!!declaration.modifiers?.some(m=>m.kind===ts.SyntaxKind.ExportKeyword||m.kind===ts.SyntaxKind.PublicKeyword);
      }else if(index.analysis==='lezer-rust-syntax')visible=!!span.node.getChild('Vis');
      else continue;
      const key=JSON.stringify([name,span.from,span.to]);if(seen.has(key))continue;seen.add(key);
      sites.push({name,from:span.from,to:span.to,public:visible,owner,order});continue;
    }
    if(index.analysis==='typescript-syntax'){
      const ts=compiler,node=span.node;let declaration=node;
      if(ts.isFunctionDeclaration(node)){
        if(!ts.isSourceFile(node.parent))continue;
      }else if((ts.isArrowFunction(node)||ts.isFunctionExpression(node))&&ts.isVariableDeclaration(node.parent)&&ts.isIdentifier(node.parent.name)){
        const variable=node.parent,list=variable.parent,statement=list?.parent;
        if(!ts.isVariableDeclarationList(list)||!ts.isVariableStatement(statement)||!ts.isSourceFile(statement.parent))continue;
        declaration=statement;name=variable.name.text;order=variable.getStart();
      }else continue;
      visible=!!declaration.modifiers?.some(modifier=>modifier.kind===ts.SyntaxKind.ExportKeyword);
    }else if(index.analysis==='lezer-rust-syntax'){
      if(span.node.parent?.name!=='SourceFile')continue;
      visible=!!span.node.getChild('Vis');
    }else continue;
    if(typeof name!=='string'||name.length>128||!/^[$A-Z_a-z][\w$]*$/.test(name))continue;
    const key=JSON.stringify([name,span.from,span.to]);if(seen.has(key))continue;seen.add(key);
    sites.push({name,from:span.from,to:span.to,public:visible,order});
  }
  return sites.sort((a,b)=>Number(b.public)-Number(a.public)||a.from-b.from||a.order-b.order||a.to-b.to).slice(0,maxSites).map(({order,...site})=>site);
}

/** Bare value-reference syntax only; bindings, imports and parser coverage remain unresolved. */
export function codeReferenceSites(doc,{from=0,to=typeof doc?.text==='string'?doc.text.length:0,maxReferences=32}={}) {
  if(!Number.isInteger(maxReferences)||maxReferences<1||maxReferences>128)throw new Error('Maximum references must be 1..128');
  if(!Number.isInteger(from)||!Number.isInteger(to)||from<0||to<from)throw new Error('Reference range bounds must be ordered nonnegative integers');
  if(!doc||typeof doc.relative!=='string'||typeof doc.text!=='string')return [];
  if(to>doc.text.length)throw new Error('Reference range bounds exceed the source text');
  if(!supported.test(doc.relative))return [];
  const index=structure(doc);if(!index)return [];
  if(index.analysis==='lezer-rust-syntax'){
    let root=index.spans[0]?.node??index.refs[0]?.node;
    while(root?.parent)root=root.parent;
    if(root){
      const cursor=root.cursor();let visited=0;
      do{if(++visited>50000||cursor.type.isError)return [];}while(cursor.next());
    }
  }
  return index.refs.filter(ref=>{
    if(ref.relation!=='reference'||ref.from<from||ref.to>to||ref.name.length>128||!/^[$A-Z_a-z][\w$]*$/.test(ref.name))return false;
    const node=ref.node;
    if(index.analysis==='typescript-syntax'){
      const ts=compiler,parent=node.parent;
      if(!ts.isIdentifier(node)||(ts.isPropertyAccessExpression(parent)&&parent.name===node))return false;
      if((ts.isJsxAttribute(parent)&&parent.name===node)||((ts.isJsxOpeningElement(parent)||ts.isJsxClosingElement(parent)||ts.isJsxSelfClosingElement(parent))&&parent.tagName===node))return false;
      for(let ancestor=parent;ancestor&&!ts.isSourceFile(ancestor);ancestor=ancestor.parent){
        if(ts.isTypeNode(ancestor)||ts.isImportDeclaration(ancestor)||ts.isExportDeclaration(ancestor)||ts.isJsxNamespacedName(ancestor))return false;
      }
      let value=node;
      while(value.parent&&(ts.isParenthesizedExpression(value.parent)||ts.isNonNullExpression(value.parent)||ts.isAsExpression(value.parent)||ts.isTypeAssertionExpression(value.parent)||ts.isSatisfiesExpression(value.parent)))value=value.parent;
      const usage=value.parent;
      if(((ts.isCallExpression(usage)||ts.isNewExpression(usage))&&usage.expression===value)||(ts.isTaggedTemplateExpression(usage)&&usage.tag===value))return false;
      return doc.text.slice(node.getStart(),node.end)===ref.name;
    }
    if(index.analysis==='lezer-rust-syntax'){
      if(node.name!=='Identifier')return false;
      for(let ancestor=node.parent;ancestor;ancestor=ancestor.parent)if(ancestor.name==='ScopedIdentifier')return false;
      let value=node;
      while(value.parent?.name==='ParenthesizedExpression'||value.parent?.name==='GenericFunction')value=value.parent;
      if(value.parent?.name==='CallExpression'&&value.parent.firstChild?.from===value.from)return false;
      return doc.text.slice(node.from,node.to)===ref.name;
    }
    return false;
  }).sort((a,b)=>a.from-b.from||a.to-b.to).slice(0,maxReferences)
    .map(ref=>({name:ref.name,from:ref.from,to:ref.to,owner:ref.owner??null,analysis:index.analysis}));
}

/** JS/TS syntactic control prefixes only, not runtime conditions or complete coverage.
 * Supports if branches, ?: arms, logical RHS, loop bodies and switch clauses.
 * do-body prefixes do not include the later condition; switch prefixes do not
 * establish fallthrough or case matching. Never cross a function boundary.
 * Partial syntax analysis aborts when traversal plus ancestor work exceeds 50000 steps.
 */
export function codeGuardContext(chunk,{maxBytes=4096}={}) {
  if(!Number.isInteger(maxBytes)||maxBytes<128||maxBytes>4096)throw new Error('Guard context budget must be 128..4096 bytes');
  const doc=chunk?.doc;
  if(!doc||typeof doc.text!=='string'||typeof doc.relative!=='string'||!/\.(?:[cm]?[jt]sx?)$/i.test(doc.relative)||!Number.isSafeInteger(chunk.from)||!Number.isSafeInteger(chunk.to)||chunk.from<0||chunk.to<=chunk.from||chunk.to>doc.text.length||chunk.text!==doc.text.slice(chunk.from,chunk.to))return null;
  const parsed=structure(doc);if(!parsed?.file)return null;
  const ts=compiler,file=parsed.file,required=[],stack=[file];let visited=0;
  const inside=(node,branch)=>branch&&node.getStart(file)>=branch.getStart(file)&&node.end<=branch.end;
  const bodyStart=body=>body.getStart(file)+(ts.isBlock(body)?1:0);
  function prefix(from,to){
    if(from>=to||from>=chunk.from&&to<=chunk.to)return;
    required.push({from,to});
  }
  while(stack.length){
    if(++visited>50000)return null;
    const node=stack.pop();
    if(node.end<=chunk.from||node.getStart(file)>=chunk.to)continue;
    const children=[];ts.forEachChild(node,child=>{children.push(child);});
    if(children.length){stack.push(...children);continue;}
    for(let parent=node.parent;parent&&!ts.isSourceFile(parent);parent=parent.parent){
      if(++visited>50000)return null;
      if(ts.isFunctionLike(parent))break;
      if(ts.isIfStatement(parent)){
        const branch=inside(node,parent.thenStatement)?parent.thenStatement:inside(node,parent.elseStatement)?parent.elseStatement:null;
        if(branch)prefix(parent.getStart(file),bodyStart(branch));
      } else if(ts.isConditionalExpression(parent)){
        const arm=inside(node,parent.whenTrue)?parent.whenTrue:inside(node,parent.whenFalse)?parent.whenFalse:null;
        if(arm)prefix(parent.getStart(file),arm.getStart(file));
      } else if(ts.isBinaryExpression(parent)&&[ts.SyntaxKind.AmpersandAmpersandToken,ts.SyntaxKind.BarBarToken,ts.SyntaxKind.QuestionQuestionToken].includes(parent.operatorToken.kind)&&inside(node,parent.right)){
        prefix(parent.getStart(file),parent.right.getStart(file));
      } else if((ts.isForStatement(parent)||ts.isForInStatement(parent)||ts.isForOfStatement(parent)||ts.isWhileStatement(parent)||ts.isDoStatement(parent))&&inside(node,parent.statement)){
        prefix(parent.getStart(file),bodyStart(parent.statement));
      } else if(ts.isCaseClause(parent)||ts.isDefaultClause(parent)){
        const statement=parent.statements[0],owner=parent.parent?.parent;
        if(statement&&ts.isSwitchStatement(owner)&&node.getStart(file)>=statement.getStart(file))prefix(owner.getStart(file),statement.getStart(file));
      }
    }
  }
  const merged=[];
  for(const range of required.sort((a,b)=>a.from-b.from||a.to-b.to)){
    const previous=merged.at(-1);
    if(previous&&range.from<=previous.to)previous.to=Math.max(previous.to,range.to);else merged.push({...range});
  }
  const from=Math.min(chunk.from,...merged.map(r=>r.from)),to=Math.max(chunk.to,...merged.map(r=>r.to)),text=doc.text.slice(from,to);
  const proposal=Buffer.byteLength(text)<=maxBytes?{...chunk,from,to,text,start:doc.text.slice(0,from).split('\n').length,end:doc.text.slice(0,to-1).split('\n').length}:null;
  return {required:merged,proposal};
}
