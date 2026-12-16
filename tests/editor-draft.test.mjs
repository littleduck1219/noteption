import test from 'node:test';
import assert from 'node:assert/strict';
import { loadDraft, saveDraft, clearDraft } from '../desktop/src/editor-draft.mjs';
const storage = () => { const data=new Map();return {getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,value),removeItem:key=>data.delete(key)}; };
const note={key:{kind:'cheatsheet',projectId:null,relative:'📘 Loop.md'},path:'/store/Cheatsheets/📘 Loop.md',title:'Loop',content:'# Loop',token:'original',contextToken:'context'};
test('unsaved Markdown and relation choices survive a new session', () => {
  const local=storage();
  saveDraft({note,content:'# Loop\nnew work',links:{projectIds:[],token:'links',contextToken:'context'},ids:['project-a']},local);
  const recovered=loadDraft(local);
  assert.equal(recovered.content,'# Loop\nnew work');
  assert.deepEqual(recovered.ids,['project-a']);
  assert.equal(recovered.note.token,'original');
  clearDraft(local); assert.equal(loadDraft(local),null);
});
test('new unsaved notes restore while malformed caches are ignored', () => {
  const local=storage();
  saveDraft({note:{...note,token:null},content:note.content,links:null,ids:[]},local);
  assert.equal(loadDraft(local).note.token,null);
  local.setItem('noteption:editor-draft','invalid');
  assert.equal(loadDraft(local),null);
});
test('quota failure preserves and marks the prior backup until a successful write', () => {
  const local=storage();
  saveDraft({note,content:'prior work',links:null,ids:[]},local);
  const set=local.setItem;
  local.setItem=(key,value)=>{if(key==='noteption:editor-draft')throw new Error('quota');set(key,value);};
  assert.throws(()=>saveDraft({note,content:'latest work',links:null,ids:[]},local));
  assert.equal(loadDraft(local).content,'prior work');
  assert.equal(loadDraft(local).stale,true);
  local.setItem=set;
  saveDraft({note,content:'latest work',links:null,ids:[]},local);
  assert.equal(loadDraft(local).stale,false);
});
test('conflict backup is independent of the normal editor lifecycle', async () => {
  const {preserveDraft}=await import('../desktop/src/editor-draft.mjs');const local=storage();
  preserveDraft({note,content:'my changes',links:null,ids:[]},local);clearDraft(local);
  assert.equal(JSON.parse(local.getItem('noteption:editor-draft:conflict-backup')).content,'my changes');
});
test('conflict replacement requires a readable durable backup',async()=>{
 const {preserveDraft}=await import('../desktop/src/editor-draft.mjs');
 const value={note,content:'latest edits',links:null,ids:[]};
 assert.throws(()=>preserveDraft(value,{setItem(){},getItem(){return null;}}),/복구/);
});
