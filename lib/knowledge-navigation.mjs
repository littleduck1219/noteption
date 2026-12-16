import path from 'node:path';
import { evidenceRole } from './retrieval-policy.mjs';
import { orderNavigationDocuments } from './navigation-roles.mjs';

// Navigation hints only: membership in this index is the scope boundary.
export function knowledgeNavigation(index,result,budget,query,storageRoot) {
  if(!index)return null;
  const docs=index.documents,byPath=new Map(),byName=new Map();
  for(const doc of docs){
    byPath.set(doc.path,doc);
    for(const key of new Set([doc.title,path.basename(doc.relative,'.md')])){
      if(!key)continue;
      const entries=byName.get(key)??new Set();entries.add(doc);byName.set(key,entries);
    }
  }
  const hubs=docs.filter(doc=>evidenceRole({doc,heading:''})==='index'||/^[📒📕]/u.test(path.basename(doc.relative)));
  const linked=new Set();let capped=hubs.length>32;
  for(const hub of hubs.slice(0,32)){
    // Strip code examples before interpreting Markdown or wikilinks.
    let fence=null;
    const prose=hub.text.split('\n').map(line=>{
      const marker=line.match(/^ {0,3}(`{3,}|~{3,})/);
      if(marker){
        if(!fence){
          if(marker[1][0]!=='`'||!line.slice(marker[0].length).includes('`'))fence=marker[1];
        }else if(marker[1][0]===fence[0]&&marker[1].length>=fence.length&&/^\s*$/.test(line.slice(marker[0].length)))fence=null;
        return '';
      }
      return fence?'':line;
    }).join('\n').replace(/(`+)[\s\S]*?\1/g,'');
    let count=0;
    for(const match of prose.matchAll(/\[\[([^\]|]+)(?:\|[^\]]+)?\]\]|\]\(([^)]+\.md(?:#[^)]*)?)\)/g)){
      if(count++>=64){capped=true;break;}
      let name=(match[1]??match[2]).split('#')[0];
      try{name=decodeURIComponent(name);}catch{continue;}
      if(!name||/^(?:[a-z]+:|\/|\\)/i.test(name))continue;
      const filename=name.replace(/\.md$/i,'')+'.md';
      const paths=[path.resolve(path.dirname(hub.path),filename)];
      if(match[1]){
        paths.push(path.resolve(hub.root,filename));
        if(storageRoot)paths.push(path.resolve(storageRoot,filename));
      }
      const matches=new Set(paths.map(p=>byPath.get(p)).filter(Boolean));
      if(match[1]&&!/[\/\\]/.test(name))for(const doc of byName.get(name.replace(/\.md$/i,''))??[])matches.add(doc);
      if(matches.size===1)linked.add([...matches][0]);
    }
  }
  const hubSet=new Set(hubs);
  const ordered=orderNavigationDocuments(docs,query,doc=>linked.has(doc)?2:hubSet.has(doc)?1:0);
  const files=[],value={ranked:false,selection:'hub-links-and-role-hints',files,truncated:Boolean(index.truncated||capped)};
  for(const doc of ordered){
    if(files.length>=8){value.truncated=true;break;}
    files.push({rootId:doc.kind,relativePath:doc.relative});
    if(Buffer.byteLength(JSON.stringify(value))>768||Buffer.byteLength(JSON.stringify({...result,knowledgeNavigation:value}))>budget){files.pop();value.truncated=true;}
  }
  return files.length?value:null;
}

// Explicit text references are navigation, never proof of a semantic dependency.
export function sourceKnowledgeNavigation(index, sourceDoc, result, budget) {
  if(!index||!sourceDoc)return null;
  const files=[],value={sourceFile:sourceDoc.relative,evidence:false,ranked:false,selection:'explicit-source-reference',files,truncated:Boolean(index.truncated||index.warnings.length)};
  const escape=value=>value.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  const boundary=String.raw`[\p{L}\p{N}_./\\-]`;
  const reference=new RegExp(`(?<!${boundary})(?:${[sourceDoc.path,sourceDoc.relative].map(escape).join('|')})(?!${boundary})`,'u');
  for(const doc of index.documents){
    const lines=doc.text.split('\n');
    let metadata=/^\uFEFF?---[ \t]*\r?$/.test(lines[0]),fence=null,comment=false,referenceLine=null;
    for(let i=metadata?1:0;i<lines.length;i++){
      let line=lines[i].replace(/\r$/,'');
      if(metadata){if(/^---[ \t]*$/.test(line))metadata=false;continue;}
      if(fence){
        const close=line.match(/^ {0,3}(`{3,}|~{3,})[ \t]*$/);
        if(close&&close[1][0]===fence[0]&&close[1].length>=fence.length)fence=null;
        continue;
      }
      let prose='';
      while(line){
        if(comment){const end=line.indexOf('-->');if(end<0){line='';break;}line=line.slice(end+3);comment=false;}
        const start=line.indexOf('<!--');
        if(start<0){prose+=line;break;}
        prose+=line.slice(0,start)+' ';line=line.slice(start+4);comment=true;
      }
      const marker=prose.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
      if(marker){if(marker[1][0]!=='`'||!marker[2].includes('`'))fence=marker[1];continue;}
      if(reference.test(prose)){referenceLine=i+1;break;}
      for(const match of prose.matchAll(/(?<!`)`([^`\n]+)`(?!`)|\[[^\]\n]*\]\(([^)\s]+)\)|\[\[([^\]|\n]+)(?:\|[^\]\n]*)?\]\]/g)){
        let target=match[1]??match[2]??match[3];
        if(!match[1]){try{target=decodeURIComponent(target.split('#')[0]);}catch{continue;}}
        if(!target||/[\x00-\x1f\\]/.test(target)||/^[a-z][a-z0-9+.-]*:/i.test(target))continue;
        const candidates=path.isAbsolute(target)?[path.resolve(target)]:[path.resolve(result.roots.source,target),path.resolve(path.dirname(doc.path),target)];
        if(candidates.includes(sourceDoc.path)){referenceLine=i+1;break;}
      }
      if(referenceLine)break;
    }
    if(!referenceLine)continue;
    if(files.length===4){value.truncated=true;break;}
    files.push({rootId:doc.kind,relativePath:doc.relative,referenceLine});
    if(Buffer.byteLength(JSON.stringify(value))>768||Buffer.byteLength(JSON.stringify({...result,sourceKnowledgeNavigation:value}))>budget){files.pop();value.truncated=true;}
  }
  return files.length?value:null;
}
