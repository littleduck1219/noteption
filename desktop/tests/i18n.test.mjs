import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import english from '../src/messages.mjs';
import { readLocale, setLocale, getLocale, subscribeLocale, t, message } from '../src/i18n.mjs';
test('English is the safe default and only explicit Korean overrides it',()=>{
 for(const value of [null,'en','invalid','system'])assert.equal(readLocale({getItem:()=>value}),'en');
 assert.equal(readLocale({getItem:()=>{throw Error('denied');}}),'en');
 assert.equal(readLocale({getItem:()=> 'ko'}),'ko');
});
test('switching locale notifies subscribers and applies despite storage denial',()=>{
 let changes=0;const unsubscribe=subscribeLocale(()=>changes++);const stored=[];
 assert.equal(setLocale('ko',{setItem:(...args)=>stored.push(args)}),true);assert.equal(getLocale(),'ko');assert.equal(t('프로젝트'),'프로젝트');
 assert.equal(setLocale('en',{setItem:()=>{throw Error('denied');}}),false);assert.equal(t('프로젝트'),'Projects');assert.equal(changes,2);unsubscribe();
 assert.equal(stored[0][0],'noteption.locale');assert.throws(()=>setLocale('invalid'));assert.equal(getLocale(),'en');
});
test('message placeholders preserve dynamic paths and escape no user data',()=>{
 setLocale('en',null);const path='/home/사용자/프로젝트/{0}';
 assert.equal(t('기록된 경로: {0} (현재 PC 및 원격 접속 상태 미확인)',path),`Recorded path: ${path} (local availability and remote access not verified)`);
 assert.equal(message('위키 문서 12개 누락'),'12 wiki documents missing');
 assert.equal(message(`문서를 읽을 수 없습니다: ${path}: permission denied`),`Could not read document: ${path}: permission denied`);
 assert.equal(message('Unknown technical error'),'Unknown technical error');
});
test('translations keep all placeholder slots and literal UI keys are covered',()=>{
 const slots=value=>[...value.matchAll(/\{(\d+)\}/g)].map(match=>match[1]).sort();
 for(const [source,translated] of Object.entries(english))assert.deepEqual(slots(translated),slots(source),source);
 for(const file of readdirSync(new URL('../src/',import.meta.url)).filter(file=>file.endsWith('.tsx'))){const source=readFileSync(new URL('../src/'+file,import.meta.url),'utf8');for(const match of source.matchAll(/\bt\(("(?:[^"\\]|\\.)*")/g)){const key=JSON.parse(match[1]);if(/[가-힣]/.test(key))assert.ok(Object.hasOwn(english,key),`${file}: ${key}`);}}
});

test('preview labels follow locale without translating user filenames', async()=>{
 const {shortenProjectPath}=await import('../src/project-preview.mjs');
 const project={wikiRoot:'/store/wiki',storageRoot:'/store',projectPath:'/repo'};
 for(const [locale,label] of [['en','Wiki'],['ko','위키'],['en','Wiki']]){
  setLocale(locale,null);
  assert.equal(shortenProjectPath('/store/wiki/한글.md',project,t),`${label}/한글.md`);
  assert.equal(t('보존'),locale==='en'?'Preserve':'보존');
 }
});
