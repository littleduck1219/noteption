import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createReadOnlyTools} from '../lib/mcp-tools.mjs';
import {readSourceRange} from '../lib/retrieval.mjs';
function fixture(t){
 const home=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'noteption-mcp-tools-')));t.after(()=>fs.rmSync(home,{recursive:true,force:true}));
 const source=path.join(home,'source');fs.mkdirSync(source);fs.mkdirSync(path.join(home,'.noteption'));
 fs.writeFileSync(path.join(home,'.noteption/projects.json'),JSON.stringify([{id:'p',name:'P',projectPath:source,storageRoot:path.join(home,'storage'),wikiRoot:path.join(home,'storage/wiki')}]));
 const text='// 😀\r\nexport function run() {\r\n return 42;\r\n}\r\n';fs.writeFileSync(path.join(source,'a.ts'),text);
 return {home,source,text,args:{home,projectPath:source,file:'a.ts',start:2,end:4}};
}
test('source range preserves exact rows, UTF16 offsets, CRLF and snapshot hash',t=>{
 const f=fixture(t),r=readSourceRange(f.args),e=r.results[0];
 assert.equal(e.numberedText,'2: export function run() {\r\n3:  return 42;\r\n4: }\r\n');assert.equal(e.offsets.from,f.text.indexOf('export'));assert.equal(e.offsets.to,f.text.length);assert.equal(e.citationRange,'2-4');assert.equal(e.citationScope,'excerpt');assert.equal(r.answerVerified,false);assert.equal(r.ranked,false);
 assert.deepEqual(readSourceRange({...f.args,expectedHash:e.hash}),r);assert.throws(()=>readSourceRange({...f.args,expectedHash:'0'.repeat(64)}),/hash/);
});
test('source read rejects unsafe paths, invalid rows and oversized exact results',t=>{
 const f=fixture(t);for(const extra of[{start:0},{end:5},{end:300},{start:3,end:2},{start:'2'},{file:'../a.ts'},{file:'.env'},{budget:1499}])assert.throws(()=>readSourceRange({...f.args,...extra}));
 fs.symlinkSync(path.join(f.source,'a.ts'),path.join(f.source,'link.ts'));assert.throws(()=>readSourceRange({...f.args,file:'link.ts'}));
 fs.writeFileSync(path.join(f.source,'a.ts'),'x'.repeat(5000));assert.throws(()=>readSourceRange({...f.args,start:1,end:1,budget:1500}));
});
test('tool catalog is isolated and startup requires explicit authority',t=>{
 const f=fixture(t);assert.throws(()=>createReadOnlyTools({}));assert.throws(()=>createReadOnlyTools({home:f.home,project:'p',projectPath:f.source}));
 const tools=createReadOnlyTools({home:f.home,projectPath:f.source});const catalog=tools.listTools();assert.equal(catalog.length,4);catalog.pop();assert.equal(tools.listTools().length,4);
 for(const tool of tools.listTools()){assert.equal(tool.inputSchema.additionalProperties,false);assert.equal(tool.annotations.readOnlyHint,true);}
 const result=tools.callTool('source_read',{file:'a.ts',start:2,end:4});assert.ok(!result.isError);assert.equal(JSON.parse(result.content[0].text).results[0].start,2);
});
test('tool arguments cannot override binding or dispatch unknown handlers',t=>{
 const f=fixture(t),tools=createReadOnlyTools({home:f.home,project:'p'});
 for(const [name,args] of[['source_symbols',{file:'a.ts',home:'/tmp'}],['source_read',{file:'a.ts',start:2,end:4,project:'other'}],['__proto__',{}],['source_symbols',{file:42}],['retrieve_evidence',{query:'x',budget:'6000'}]])assert.equal(tools.callTool(name,args).isError,true);
 assert.ok(!tools.callTool('source_symbols',{file:'a.ts'}).isError);
});
test('source mutation detected after first snapshot read',t=>{
 const f=fixture(t),original=fs.readFileSync;let count=0;
 fs.readFileSync=function(file,...args){const value=original.call(this,file,...args);if(String(file)===path.join(f.source,'a.ts')&&++count===1)fs.writeFileSync(file,'changed');return value;};
 try{assert.throws(()=>readSourceRange(f.args),/changed/);}finally{fs.readFileSync=original;}
});

test('owner registry changes fail closed for the running server',t=>{
 const f=fixture(t),tools=createReadOnlyTools({home:f.home,project:'p'});
 fs.writeFileSync(path.join(f.home,'.noteption/projects.json'),'[]');
 assert.equal(tools.callTool('source_symbols',{file:'a.ts'}).isError,true);
});

test('retrieve tool scopes known-file evidence without certifying global absence',t=>{
 const f=fixture(t),tool=createReadOnlyTools({home:f.home,projectPath:f.source}).listTools().find(x=>x.name==='retrieve_evidence');
 assert.match(tool.description,/Known-file edits: reuse source originals and read linked documents/);
 assert.match(tool.description,/Missing verification there is unknown; do not search unrelated documents to prove absence/);
 assert.match(tool.description,/Expand for explicit scope or relevant dependencies/);
 assert.equal(tool.annotations.readOnlyHint,true);
});
