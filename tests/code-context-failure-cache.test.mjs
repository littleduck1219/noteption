import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require=createRequire(import.meta.url);

// Instrument the real parser in this test-file process; never substitute an AST.
async function withParserCounter(run,{throwAfterParse=false}={}) {
  const path=require.resolve('typescript'),ts=require(path),entry=require.cache[path];
  let calls=0;
  entry.exports=new Proxy(ts,{get(target,key){
    if(key==='createSourceFile')return (...args)=>{
      calls++;
      const file=ts.createSourceFile(...args);
      if(throwAfterParse&&args[1].includes('broken'))throw new Error('parser dependency failure');
      return file;
    };
    return Reflect.get(target,key);
  }});
  try {
    const api=await import(`../lib/code-context.mjs?failure-cache=${Math.random()}`);
    await run(api,()=>calls);
  } finally {entry.exports=ts;}
}
function exerciseFallback(api,doc) {
  const chunk={doc,from:0,to:Math.min(40,doc.text.length),text:doc.text.slice(0,40)};
  for(let i=0;i<4;i++) {
    assert.deepEqual(api.codeContextChunks(doc,{symbol:'broken'}),[]);
    assert.equal(api.completeCodeChunk(chunk),chunk);
    assert.equal(api.controlEvidence(chunk),null);
  }
}
function repairAndCheck(api,doc,calls) {
  doc.text='function broken() { return <button>Save</button>; }';
  assert.ok(api.codeContextChunks(doc,{symbol:'broken'}).length>0);
  assert.equal(calls(),2,'changed text must parse again');
  assert.equal(api.controlEvidence({doc,from:0,to:doc.text.length}).controls[0].label,'Save');
  assert.equal(calls(),2,'successful repair is cached too');
}
test('malformed syntax is parsed once across context consumers and invalidates on text change',async()=>{
  await withParserCounter((api,calls)=>{
    const doc={relative:'broken.tsx',text:'function broken( { return <button>Save</button>; }'};
    exerciseFallback(api,doc);
    assert.equal(calls(),1);
    repairAndCheck(api,doc,calls);
    const other={...doc};
    assert.ok(api.codeContextChunks(other,{symbol:'broken'}).length>0);
    assert.equal(calls(),3,'distinct document objects do not share cache entries');
  });
});
test('traversal-cap fallback is parsed once and invalidates on text change',async()=>{
  await withParserCounter((api,calls)=>{
    const doc={relative:'large.tsx',text:'const broken = 1;\n'.repeat(13000)};
    exerciseFallback(api,doc);
    assert.equal(calls(),1);
    repairAndCheck(api,doc,calls);
  });
});
test('caught parser dependency failures are cached without changing lexical fallback',async()=>{
  await withParserCounter((api,calls)=>{
    const doc={relative:'broken.tsx',text:'const broken = 1;'};
    exerciseFallback(api,doc);
    assert.equal(calls(),1);
    doc.text='function recovered() { return 1; }';
    assert.ok(api.codeContextChunks(doc,{symbol:'recovered'}).length>0);
    assert.equal(calls(),2);
  },{throwAfterParse:true});
});
