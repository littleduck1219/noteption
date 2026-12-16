import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable,Writable} from 'node:stream';
import {serveMcp} from '../lib/mcp-server.mjs';
const request=(id,method,params)=>({jsonrpc:'2.0',id,method,...(params===undefined?{}:{params})});
const notification=method=>({jsonrpc:'2.0',method});
const init=version=>request(1,'initialize',{protocolVersion:version,capabilities:{},clientInfo:{name:'test',version:'1'}});
async function run(messages,{adapter,raw,output}={}){
 let text='';const input=Readable.from(raw??[Buffer.from(messages.map(x=>typeof x==='string'?x:JSON.stringify(x)).join('\n')+'\n')]);
 output??=new Writable({write(chunk,encoding,done){text+=chunk;done();}});
 let calls=0;adapter??={listTools:()=>[{name:'lookup',inputSchema:{type:'object'}}],callTool:()=>{calls++;return{content:[{type:'text',text:'safe'}]};}};
 await serveMcp({input,output,adapter});return{rows:text.trim()?text.trim().split('\n').map(x=>JSON.parse(x)):[],calls};
}
test('legacy lifecycle versions negotiate and gate tools until initialized notification',async()=>{
 for(const version of['2024-11-05','2025-03-26','2025-06-18','2025-11-25','2099-01-01']){
  const {rows}=await run([request(0,'ping'),request(2,'tools/list'),init(version),request(3,'tools/list'),notification('notifications/initialized'),request(4,'tools/list'),request(5,'tools/call',{name:'lookup',arguments:{}})]);
  assert.equal(rows.length,6);assert.deepEqual(rows[0].result,{});assert.equal(rows[1].error.code,-32002);assert.equal(rows[2].result.protocolVersion,version==='2099-01-01'?'2025-11-25':version);assert.deepEqual(rows[2].result.capabilities,{tools:{listChanged:false}});assert.deepEqual(rows[2].result.serverInfo,{name:'noteption',version:'0.1.7'});assert.equal(rows[3].error.code,-32002);assert.equal(rows[4].result.tools[0].name,'lookup');assert.equal(rows[5].result.content[0].text,'safe');
 }
});
test('unknown methods discover fallback and notifications never reply or call tools',async()=>{
 const{rows,calls}=await run([request(9,'server/discover'),init('2025-11-25'),notification('notifications/initialized'),{jsonrpc:'2.0',method:'tools/call',params:{name:'lookup'}},notification('unknown'),request('x','unknown')]);assert.equal(rows.length,3);assert.equal(rows[0].error.code,-32601);assert.equal(rows[2].error.code,-32601);assert.equal(calls,0);
});
test('parse errors batches null/fraction ids and malformed envelopes use id null',async()=>{
 const{rows}=await run(['{',[],request(null,'ping'),request(1.5,'ping'),{jsonrpc:'1.0',id:1,method:'ping'}]);assert.equal(rows.length,5);for(const row of rows)assert.equal(row.id,null);assert.equal(rows[0].error.code,-32700);for(const row of rows.slice(1))assert.equal(row.error.code,-32600);
});
test('tool argument failures are bounded sanitized MCP errors without raw stack',async()=>{
 const adapter={listTools:()=>[],callTool(){throw new Error('/private/secret token=abcd\nSTACK');}};const{rows}=await run([init('2025-11-25'),notification('notifications/initialized'),request(2,'tools/call',{name:'lookup',arguments:{}})],{adapter});assert.equal(rows[1].result.isError,true);assert.ok(!JSON.stringify(rows).includes('secret'));assert.ok(JSON.stringify(rows[1]).length<400);
});
test('chunk boundaries preserve UTF8 strict framing and reject final unterminated request',async()=>{
 const buffer=Buffer.from(JSON.stringify(request('한글','ping'))+'\n');const{rows}=await run([],{raw:[...buffer].map(b=>Buffer.from([b]))});assert.equal(rows[0].id,'한글');await assert.rejects(run([],{raw:[buffer.subarray(0,-1)]}),/MCP transport/);
});
test('oversized and malformed UTF8 inputs reject without unbounded line accumulation',async()=>{
 for(const raw of[[Buffer.alloc(65537,65)],[Buffer.from([0xff,10])]])await assert.rejects(run([],{raw}),/MCP transport/);
});
test('backpressure waits for delayed writes and stream errors reject safely',async()=>{
 let count=0;const output=new Writable({highWaterMark:1,write(c,e,done){setTimeout(()=>{count++;done();},2);}});await run([request(1,'ping'),request(2,'ping')],{output});assert.equal(count,2);
 const bad=new Writable({write(c,e,done){done(new Error('private'));}});await assert.rejects(run([request(1,'ping')],{output:bad}),/MCP transport/);
});
test('invalid lifecycle and tool params never invoke adapter and reinitialize rejects',async()=>{
 const{rows,calls}=await run([request(0,'initialize',{}),init('2025-11-25'),init('2025-11-25'),notification('notifications/initialized'),request(2,'tools/call',{name:'lookup',arguments:[]}),request(3,'tools/list',{cursor:'unsupported'})]);assert.equal(rows[0].error.code,-32602);assert.equal(rows[2].error.code,-32600);assert.equal(rows[3].error.code,-32602);assert.equal(rows[4].error.code,-32602);assert.equal(calls,0);
});
test('owned stream error cleanup rejects without leaking transport listeners',async()=>{
 const input=new Readable({read(){this.destroy(new Error('private input error'));}}),output=new Writable({write(c,e,done){done();}});
 await assert.rejects(serveMcp({input,output,adapter:{}}),/MCP transport/);assert.equal(output.listenerCount('error'),0);assert.equal(output.listenerCount('close'),0);
});
test('tools/list accepts client-shaped null cursor and opaque metadata while rejecting unsupported cursors',async()=>{
 const{rows}=await run([init('2025-11-25'),notification('notifications/initialized'),request(2,'tools/list',{cursor:null}),request(3,'tools/list',{cursor:null,_meta:{progressToken:7,'client/key':'opaque'}}),request(4,'tools/list',{_meta:{}}),request(5,'tools/list',{cursor:'next'}),request(6,'tools/list',{cursor:0}),request(7,'tools/list',{_meta:null}),request(8,'tools/list',{_meta:[]}),request(9,'tools/list',{unknown:true})]);
 for(const row of rows.slice(1,4))assert.equal(row.result.tools[0].name,'lookup');
 for(const row of rows.slice(4))assert.equal(row.error.code,-32602);
});
