import test from 'node:test';
import assert from 'node:assert/strict';
import { navigationSnapshotCandidates } from '../lib/navigation-snapshots.mjs';

const doc=(relative,text='An original note.',kind='wiki',file='/scoped/'+relative)=>({kind,relative,path:file,text});
const nav=documents=>({ranked:false,files:documents.map(d=>({rootId:d.kind,relativePath:d.relative}))});

test('tiny scoped corpus preserves navigation order and original references',()=>{
 const documents=[doc('Issue.md'),doc('Analysis.md'),doc('Decision.md')];
 const result=navigationSnapshotCandidates({documents},nav([documents[1],documents[0],documents[2]]),'unmatched');
 assert.equal(result.reason,'small-scoped-corpus');assert.deepEqual(result.documents,[documents[1],documents[0],documents[2]]);
 assert.equal(result.documents[0],documents[1]);
});
test('large corpus does not turn alphabetical references into evidence candidates',()=>{
 const documents=Array.from({length:8},(_,i)=>doc('Reference '+i+'.md'));
 assert.equal(navigationSnapshotCandidates({documents},nav(documents),'unmatched'),null);
});
test('large rationale and causal corpora select only role hints in existing order',()=>{
 const documents=[doc('Reference.md'),doc('Decision Current.md'),doc('Issue.md'),doc('Decision Older.md'),doc('Incident.md')];
 const navigation=nav(documents);
 assert.deepEqual(navigationSnapshotCandidates({documents},navigation,'채택 이유').documents,[documents[1],documents[3]]);
 const causal=navigationSnapshotCandidates({documents},navigation,'incident cause');
 assert.equal(causal.reason,'role-hinted-originals');assert.deepEqual(causal.documents,[documents[2],documents[4]]);
});
test('role candidates are limited to two without filling with unrelated files',()=>{
 const documents=[doc('Decision A.md'),doc('Other.md'),doc('Decision B.md'),doc('Decision C.md')];
 assert.deepEqual(navigationSnapshotCandidates({documents},nav(documents),'why').documents,[documents[0],documents[2]]);
});
test('unknown root-relative pairs reject the entire navigation reference set',()=>{
 const documents=[doc('Issue.md')],navigation=nav(documents);
 navigation.files.push({rootId:'wiki',relativePath:'../Other/Secret.md'});
 assert.equal(navigationSnapshotCandidates({documents},navigation,'cause'),null);
 assert.equal(navigationSnapshotCandidates({documents},{ranked:false,files:[{rootId:'cheatsheet',relativePath:'Issue.md'}]},'cause'),null);
});
test('code and ranked evidence are not accepted as unranked knowledge navigation',()=>{
 const documents=[doc('main.ts','const n=1','code')];
 assert.equal(navigationSnapshotCandidates({documents},nav(documents),'cause'),null);
 const wiki=[doc('Note.md')];assert.equal(navigationSnapshotCandidates({documents:wiki},{...nav(wiki),ranked:true},'anything'),null);
});
test('the same physical document under two indexed roots is emitted once',()=>{
 const first=doc('Shared.md'),alias=doc('Shared.md','An original note.','cheatsheet',first.path);
 assert.deepEqual(navigationSnapshotCandidates({documents:[first,alias]},nav([first,alias]),'unmatched').documents,[first]);
});
test('oversized priority originals reject the whole bundle instead of selecting older notes',()=>{
 const current=doc('Decision Current.md','가'.repeat(683)),older=doc('Decision Older.md','Small history.');
 assert.equal(navigationSnapshotCandidates({documents:[current,older]},nav([current,older]),'why'),null);
 const documents=[current,older,doc('Other.md'),doc('Another.md')];
 assert.equal(navigationSnapshotCandidates({documents},nav(documents),'why'),null);
});
test('whole-text byte limits include UTF8 and the complete selected set',()=>{
 const a=doc('A.md','a'.repeat(2048)),b=doc('B.md','b'.repeat(2048));
 assert.equal(navigationSnapshotCandidates({documents:[a,b]},nav([a,b]),'unmatched').documents.length,2);
 const c=doc('C.md','c');assert.equal(navigationSnapshotCandidates({documents:[a,b,c]},nav([a,b,c]),'unmatched'),null);
});
test('ambiguous indexed identities and malformed navigation fail closed',()=>{
 const a=doc('Same.md'),b=doc('Same.md','Other text.','wiki','/other/Same.md');
 assert.equal(navigationSnapshotCandidates({documents:[a,b]},nav([a]),'why'),null);
 for(const value of [null,{}, {ranked:false,files:[]}, {ranked:false,files:'not an array'}])assert.equal(navigationSnapshotCandidates({documents:[a]},value,'why'),null);
 assert.equal(navigationSnapshotCandidates(null,nav([a]),'why'),null);
});
test('navigation input stays bounded and caller objects are not modified',()=>{
 const documents=Array.from({length:9},(_,i)=>doc('Note '+i+'.md'));
 assert.equal(navigationSnapshotCandidates({documents},nav(documents),'why'),null);
 const index={documents:[doc('Only.md')]},navigation=nav(index.documents);const before=JSON.stringify({index,navigation});
 navigationSnapshotCandidates(index,navigation,'unmatched');assert.equal(JSON.stringify({index,navigation}),before);
});

test('a truncated scan cannot establish a small scoped corpus',()=>{
 const documents=[doc('A.md'),doc('B.md'),doc('C.md')];
 assert.equal(navigationSnapshotCandidates({documents,truncated:true},nav(documents),'unmatched'),null);
});
test('a truncated scan can still provide explicitly role-hinted originals',()=>{
 const issue=doc('Issue.md'),documents=[doc('A.md'),issue,doc('C.md')];
 const result=navigationSnapshotCandidates({documents,truncated:true},nav(documents),'incident cause');
 assert.equal(result.reason,'role-hinted-originals');assert.deepEqual(result.documents,[issue]);
});
