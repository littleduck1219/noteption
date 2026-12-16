import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readTheme, applyTheme, createThemeTransition, createNativeThemeQueue } from '../src/theme.mjs';
test('validates storage and survives denial', () => {
 for (const value of ['system','light','dark']) assert.equal(readTheme({getItem:()=>value}), value);
 assert.equal(readTheme({getItem:()=> 'bad'}), 'system');
 assert.equal(readTheme({getItem(){throw Error();}}), 'system');
});
test('system removes override and resolves color scheme',()=>{
 const root={dataset:{theme:'light'},style:{}};
 applyTheme(root,'system',true); assert.equal(root.dataset.theme,undefined); assert.equal(root.style.colorScheme,'');
});
test('interrupted and failed capture applies each mutation once',async()=>{
 const callbacks=[], changes=[];
 const root={classList:{add(){},remove(){}}};
 const run=createThemeTransition({root,reduced:()=>false,start:update=>{callbacks.push(update);return {skipTransition(){},ready:Promise.reject(Error()),finished:Promise.resolve()};}});
 run(()=>changes.push('light')); run(()=>changes.push('dark'));
 callbacks.forEach(fn=>fn()); await Promise.resolve(); await Promise.resolve();
 assert.deepEqual(changes,['light','dark']);
});
test('native updates stay ordered after rejection',async()=>{
 const calls=[]; let release;
 const queue=createNativeThemeQueue(async value=>{calls.push(value); if(value==='light') await new Promise(r=>release=r); if(value==='dark') throw Error();});
 const a=queue('light'); await Promise.resolve(); const b=queue('dark').catch(()=>{}); const c=queue('system');
 assert.deepEqual(calls,['light']);release();await Promise.all([a,b,c]);assert.deepEqual(calls,['light','dark',null]);
});
test('startup applies saved theme before boot despite blocked storage',async()=>{
 const {readFile}=await import('node:fs/promises');const {runInNewContext}=await import('node:vm');
 const script=await readFile(new URL('../public/theme-init.js',import.meta.url),'utf8');
 for(const saved of ['light','dark','system','invalid','denied']){
  const root={dataset:{},style:{}};
  runInNewContext(script,{document:{documentElement:root},localStorage:{getItem(){if(saved==='denied')throw Error();return saved;}},matchMedia:()=>({matches:true})});
  assert.equal(root.dataset.theme,['light','dark'].includes(saved)?saved:undefined);
  assert.equal(root.style.colorScheme,['light','dark'].includes(saved)?saved:'');
 }
});
test('unsupported, reduced motion and throwing capture mutate immediately once',()=>{
 for(const options of [{},{reduced:()=>true,start(){throw Error('must not capture');}},{start(){throw Error('capture');}}]){
  let changes=0;const root={classList:{add(){},remove(){}}};
  const run=createThemeTransition({root,reduced:()=>false,...options});run(()=>changes++);assert.equal(changes,1);
 }
});
