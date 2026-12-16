import test from 'node:test';
import assert from 'node:assert/strict';
import * as context from '../lib/code-context.mjs';

function evidence(text,from=0,to=text.length) {
 return context.controlEvidence({doc:{relative:'Panel.tsx',text},from,to});
}
test('static sibling controls retain exact labels and UTF16 source ranges',()=>{
 const text='const Panel=()=> <aside><button>저장 🦆</button><button aria-label="Leave">×</button></aside>;';
 const result=evidence(text);
 assert.deepEqual(result.controls.map(c=>[c.tag,c.label]),[['button','저장 🦆'],['button','Leave']]);
 for(const c of result.controls)assert.match(text.slice(c.from,c.to),/^<button/);
 assert.equal(result.analysis,'typescript-syntax');assert.equal(result.truncated,false);
});
test('conditional labels remain dynamic rather than selecting a possible rendered label',()=>{
 const text='const Panel=()=> <><button>{busy ? "Working" : "Run"}</button><input aria-label={name}/><select aria-label="Mode"/></>;';
 const result=evidence(text);
 assert.deepEqual(result.controls.map(c=>c.label),[undefined,undefined,'Mode']);
 assert.equal(result.controls[0].dynamic,true);assert.equal(result.controls[1].dynamic,true);
 assert.ok(!JSON.stringify(result).includes('Working'));
});
test('comments, strings, and custom component composition do not invent intrinsic controls',()=>{
 const text='const fake="<button>Fake</button>"; /* <button>Comment</button> */ const Panel=()=> <><Wrapper><button>Opaque child</button></Wrapper><button>Actual</button></>;';
 assert.deepEqual(evidence(text).controls.map(c=>c.label),['Actual']);
});
test('controls crossing or outside the returned evidence range are excluded',()=>{
 const text='const Panel=()=> <><button>First</button><button>Second</button></>;';
 const from=text.indexOf('<button>Second'),to=text.indexOf('</button>',from)+9;
 assert.deepEqual(evidence(text,from,to).controls.map(c=>c.label),['Second']);
 assert.equal(evidence(text,from+1,to),null);
});
test('nested named component bodies are excluded from an enclosing component excerpt',()=>{
 const text='function Panel(){function Child(){return <button>Child</button>} return <button>Parent</button>}';
 assert.deepEqual(evidence(text).controls.map(c=>c.label),['Parent']);
});
test('inventory stays bounded and never splits an oversized label',()=>{
 const text='const Panel=()=> <>'+Array.from({length:20},(_,i)=>'<button>Action '+i+'</button>').join('')+'</>;';
 const result=evidence(text);assert.ok(result.controls.length<=8);assert.equal(result.truncated,true);assert.ok(Buffer.byteLength(JSON.stringify(result))<=384);
 const big=evidence('const Panel=()=> <button>'+ '가'.repeat(500)+'</button>;');
 assert.equal(big,null);
});
test('parse failures, unsupported languages and invalid snapshot ranges yield no inventory',()=>{
 assert.equal(evidence('const Panel=()=> <button>Broken'),null);
 assert.equal(context.controlEvidence({doc:{relative:'fake.md',text:'<button>Fake</button>'},from:0,to:21}),null);
 const text='const Panel=()=> <button>Actual</button>;';
 assert.equal(evidence(text,-1,text.length),null);assert.equal(evidence(text,0,text.length+1),null);
});

test('a dynamic primary label never hides the static Korean sibling control',()=>{
 const text='const Panel=()=> <aside><button>{busy ? "진행 중" : "실행"}<span>→</span></button><button>이전 화면으로</button></aside>;';
 const result=evidence(text);assert.equal(result.controls.length,2);assert.equal(result.controls[0].dynamic,true);assert.equal(result.controls[0].label,undefined);assert.equal(result.controls[1].label,'이전 화면으로');
});
test('spread and duplicate accessibility attributes cannot establish a static label',()=>{
 const text='const Panel=()=> <><input aria-label="Before" {...props}/><input aria-label="One" aria-label={other}/></>;';
 const result=evidence(text);assert.ok(result.controls.every(c=>c.dynamic&&c.label===undefined));
});
test('cached JSX structure is invalidated after snapshot text changes',()=>{
 const doc={relative:'Panel.tsx',text:'const Panel=()=> <button>Before</button>;'};
 assert.equal(context.controlEvidence({doc,from:0,to:doc.text.length}).controls[0].label,'Before');
 doc.text='const Panel=()=> <button>After</button>;';
 assert.equal(context.controlEvidence({doc,from:0,to:doc.text.length}).controls[0].label,'After');
});

test('static label hints retain raw entity and whitespace spelling from source',()=>{
 const text='const Panel=()=> <><button>  First &amp;\n second  </button><input aria-label="A &quot; B"/><x-card><button>Opaque</button></x-card></>;';
 const result=evidence(text);assert.deepEqual(result.controls.map(c=>c.label),['First &amp;\n second','A &quot; B']);
 for(const c of result.controls)assert.ok(text.slice(c.from,c.to).includes(c.label));
});
