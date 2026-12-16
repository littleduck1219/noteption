import {test} from 'node:test';
import assert from 'node:assert/strict';
import {layoutState} from '../desktop/src/storage-layout.mjs';
test('invalid paths never show pending or indefinite inspection',()=>assert.equal(layoutState({invalid:true,changed:true,current:'bad',previous:'good',availability:'exists',pending:false}),'invalid'));
test('unaffected paths retain their checked state',()=>assert.equal(layoutState({current:'same',previous:'same',availability:'exists',pending:false}),'connected'));
test('changed paths cannot reuse old inspection',()=>{assert.equal(layoutState({current:'new',previous:'old',availability:'exists',pending:true}),'unknown');assert.equal(layoutState({current:'new',previous:'old',availability:'exists',pending:false}),'unavailable');});
