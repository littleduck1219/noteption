import { matchesNavigationRole, orderNavigationDocuments, navigationRoleHints, requestedNavigationRoles } from './navigation-roles.mjs';

/** Select existing scoped originals for navigation, never lexical matches or answers.
 * The caller must revalidate paths/hashes and the complete response byte budget.
 */
export function navigationSnapshotCandidates(index,navigation,query) {
  if(!Array.isArray(index?.documents)||!index.documents.length||index.documents.length>5000||
     navigation?.ranked!==false||!Array.isArray(navigation.files)||!navigation.files.length||navigation.files.length>8||typeof query!=='string')return null;
  const byIdentity=new Map();
  for(const doc of index.documents){
    if(!doc||!['wiki','cheatsheet'].includes(doc.kind)||typeof doc.relative!=='string')continue;
    const key=JSON.stringify([doc.kind,doc.relative]),matches=byIdentity.get(key)??new Set();
    matches.add(doc);byIdentity.set(key,matches);
  }
  const ordered=[],seenPaths=new Set();
  for(const ref of navigation.files){
    if(!ref||!['wiki','cheatsheet'].includes(ref.rootId)||typeof ref.relativePath!=='string')return null;
    const matches=byIdentity.get(JSON.stringify([ref.rootId,ref.relativePath]));
    if(matches?.size!==1)return null;
    const doc=matches.values().next().value;
    if(typeof doc.path!=='string'||!doc.path)return null;
    if(seenPaths.has(doc.path))continue;
    seenPaths.add(doc.path);ordered.push(doc);
  }
  const small=!index.truncated&&index.documents.length<=3;
  const documents=small?ordered.slice(0,3):orderNavigationDocuments(ordered.filter(doc=>matchesNavigationRole(doc,query)),query).slice(0,2);
  if(!documents.length)return null;
  let bytes=0;
  for(const doc of documents){
    if(typeof doc.text!=='string'||!doc.text.length)return null;
    const size=Buffer.byteLength(doc.text);
    // Preserve priority: an oversized current original must not leave only a
    // smaller historical note. The caller can still return the ordinary map.
    if(size>2048||(bytes+=size)>4096)return null;
  }
  return {reason:small?'small-scoped-corpus':'role-hinted-originals',documents};
}

export function missingNavigationRoles(chunks,query) {
  const requested=requestedNavigationRoles(query);
  if(!requested.length)return [];
  const represented=new Set(chunks.filter(c=>['wiki','cheatsheet'].includes(c.doc.kind)||(c.doc.kind==='code'&&/\.(?:md|txt)$/i.test(c.doc.relative))).flatMap(c=>navigationRoleHints(c.doc).roles));
  return requested.filter(role=>!represented.has(role));
}
