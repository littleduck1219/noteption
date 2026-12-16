import test from 'node:test';
import assert from 'node:assert/strict';
import * as context from '../lib/code-context.mjs';
import {evidenceRole} from '../lib/retrieval-policy.mjs';
const doc=(text,relative='src/render.ts')=>({kind:'code',relative,path:'/source/'+relative,root:'/source',title:relative,text});
const slice=(d,text)=>{const from=d.text.indexOf(text);assert.ok(from>=0);return {doc:d,from,to:from+text.length,text,heading:d.relative};};
const classify=c=>{assert.equal(typeof context.codeTemplateContent,'function');return context.codeTemplateContent(c);};
test('plain and interpolated template fragments have reference syntax ownership',()=>{
 const d=doc('function render(name:string) { return `Guide\\nCheck ${name.trim()} before saving.\\nDone`; }');
 for(const text of ['Guide','Check ${name.trim()} before saving.','before saving.']){const c=slice(d,text);assert.equal(classify(c),true);}
 assert.equal(classify(slice(doc('const page = `fixed text`;'),'fixed text')),true);
});
test('interpolation-only code and whole generator remain implementations',()=>{
 const d=doc('function render(name:string) { return `Check ${name.trim()} before saving.`; }');
 for(const text of ['name.trim()','${name.trim()}','function render(name:string) { return `Check ${name.trim()} before saving.`; }']){const c=slice(d,text);assert.equal(classify(c),false);assert.equal(evidenceRole(c),'implementation');}
});
test('nested template prose is reference while its interpolation code is implementation',()=>{
 const d=doc('const page = `outer ${`inner ${value()}`} end`;');
 assert.equal(classify(slice(d,'inner ${value()}')),true);assert.equal(classify(slice(d,'value()')),false);
});
test('quoted messages, unsupported language and malformed syntax keep legacy roles',()=>{
 for(const [text,needle,relative]of [['throw new Error("folder rejected");','folder rejected','src/error.ts'],['page = `guide`','guide','src/render.py'],['const page = `guide','guide','src/broken.ts'],['let page = format!("guide");','guide','src/main.rs']]){const c=slice(doc(text,relative),needle);assert.equal(classify(c),false);assert.equal(evidenceRole(c),'implementation');}
});
test('snapshot mutation and invalid or stale ranges do not reuse template ownership',()=>{
 const d=doc('const value = `template body`;'),c=slice(d,'template body');assert.equal(classify(c),true);
 d.text='const value = "template body";';assert.equal(classify(c),false);
 for(const patch of [{from:-1},{to:d.text.length+1},{to:c.from},{text:'not source'}])assert.equal(classify({...c,...patch}),false);
});
test('range crossing into code and test-file priority retain existing roles',()=>{
 const d=doc('const value = `template body`; run(value);');assert.equal(classify(slice(d,'template body`; run')),false);
 const c=slice(doc('const page = `guide`;','tests/render.test.ts'),'guide');assert.equal(classify(c),true);assert.equal(evidenceRole(c),'test');
});
