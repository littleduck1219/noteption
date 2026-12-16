import {test} from 'node:test';import assert from 'node:assert/strict';
import {saveBeforeLeave} from '../desktop/src/save-before-leave.mjs';
test('failed body save never advances to relation save or navigation',async()=>{const called=[];assert.equal(await saveBeforeLeave({bodyDirty:true,relationsDirty:true,saveBody:async()=>{called.push('body');return false;},saveRelations:async()=>{called.push('relations');return true;}}),false);assert.deepEqual(called,['body']);});
test('each dirty scope saves in order and both must succeed',async()=>{const called=[];assert.equal(await saveBeforeLeave({bodyDirty:true,relationsDirty:true,saveBody:async()=>{called.push('body');return true;},saveRelations:async()=>{called.push('relations');return true;}}),true);assert.deepEqual(called,['body','relations']);});
test('cleanup runs only after every required save succeeds',async()=>{
 const calls=[];const options={bodyDirty:true,relationsDirty:true,saveBody:async()=>true,saveRelations:async()=>false,afterSave:()=>calls.push('clean')};
 assert.equal(await saveBeforeLeave(options),false);assert.deepEqual(calls,[]);
 assert.equal(await saveBeforeLeave({...options,saveRelations:async()=>true}),true);assert.deepEqual(calls,['clean']);
});
