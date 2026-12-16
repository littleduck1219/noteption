import {createReadOnlyTools} from './mcp-tools.mjs';

const versions=new Set(['2024-11-05','2025-03-26','2025-06-18','2025-11-25']);
const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const identifier=value=>typeof value==='string'||(typeof value==='number'&&Number.isFinite(value)&&Number.isInteger(value));
const transportError=()=>new Error('MCP transport failed');

/** Legacy stateful MCP over newline UTF8 stdio only. No import-time I/O.
 * Injected adapter/input/output are for embedding/tests; CLI owns fixed scope.
 */
export async function serveMcp(options={}){
 const {input=process.stdin,output=process.stdout}=options;
 const adapter=options.adapter??createReadOnlyTools(options);
 let initialized=false,ready=false,failed=false;
 const onError=()=>{failed=true;if(!input.destroyed)input.destroy();};
 input.on('error',onError);output.on('error',onError);output.on('close',onError);
 async function send(value){
  if(failed||output.destroyed||output.writableEnded)throw transportError();
  const line=JSON.stringify(value)+'\n';
  await new Promise((resolve,reject)=>{
   const fail=()=>{cleanup();reject(transportError());};
   const cleanup=()=>{output.off('error',fail);output.off('close',fail);};
   output.once('error',fail);output.once('close',fail);
   try{output.write(line,error=>{cleanup();if(error||failed)reject(transportError());else resolve();});}catch{fail();}
  });
 }
 const error=(id,code,message)=>send({jsonrpc:'2.0',id,error:{code,message}});
 async function dispatch(line){
  let message;
  try{message=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(line));}
  catch(cause){if(cause instanceof SyntaxError){await error(null,-32700,'Parse error');return;}throw transportError();}
  const notification=object(message)&&message.jsonrpc==='2.0'&&typeof message.method==='string'&&!Object.hasOwn(message,'id');
  if(notification){if(message.method==='notifications/initialized'&&initialized)ready=true;return;}
  if(!object(message)||message.jsonrpc!=='2.0'||typeof message.method!=='string'||!identifier(message.id)||('params'in message&&!object(message.params))){await error(null,-32600,'Invalid Request');return;}
  const {id,method}=message,params=message.params;
  if(method==='ping'){await send({jsonrpc:'2.0',id,result:{}});return;}
  if(method==='initialize'){
   if(initialized){await error(id,-32600,'Already initialized');return;}
   if(!object(params)||typeof params.protocolVersion!=='string'||!object(params.capabilities)||!object(params.clientInfo)||typeof params.clientInfo.name!=='string'||typeof params.clientInfo.version!=='string'){
    await error(id,-32602,'Invalid initialization parameters');return;
   }
   await send({jsonrpc:'2.0',id,result:{protocolVersion:versions.has(params.protocolVersion)?params.protocolVersion:'2025-11-25',capabilities:{tools:{listChanged:false}},serverInfo:{name:'noteption',version:'0.1.7'}}});initialized=true;return;
  }
  if(method!=='tools/list'&&method!=='tools/call'){await error(id,-32601,'Method not found');return;}
  if(!ready){await error(id,-32002,'Server not initialized');return;}
  if(method==='tools/list'){
   if(params&&(Object.keys(params).some(key=>key!=='cursor'&&key!=='_meta')||(params.cursor!==undefined&&params.cursor!==null)||('_meta'in params&&!object(params._meta)))){await error(id,-32602,'Invalid tool list parameters');return;}
   try{await send({jsonrpc:'2.0',id,result:{tools:await adapter.listTools()}});}catch{if(failed)throw transportError();await error(id,-32603,'Tool listing failed');}return;
  }
  if(!object(params)||typeof params.name!=='string'||!params.name||params.name.length>128||(params.arguments!==undefined&&!object(params.arguments))){await error(id,-32602,'Invalid tool call parameters');return;}
  let result;
  try{result=await adapter.callTool(params.name,params.arguments??{});}
  catch{result={content:[{type:'text',text:'Tool call failed. Check tool arguments and the configured project scope.'}],isError:true};}
  await send({jsonrpc:'2.0',id,result});
 }
 let parts=[],length=0;
 async function fragment(bytes,complete){
  length+=bytes.length;if(length>65536)throw transportError();
  if(bytes.length)parts.push(bytes);
  if(complete){const line=Buffer.concat(parts,length);parts=[];length=0;await dispatch(line);}
 }
 try{
  for await(const value of input){
   if(failed)throw transportError();
   const bytes=Buffer.isBuffer(value)?value:Buffer.from(value);let start=0;
   for(let i=0;i<bytes.length;i++){
    if(length+i-start>65536)throw transportError();
    if(bytes[i]===10){await fragment(bytes.subarray(start,i),true);start=i+1;}
   }
   if(start<bytes.length)await fragment(bytes.subarray(start),false);
  }
  if(failed)throw transportError();
  if(length)throw transportError();
 }catch{
  if(!input.destroyed)input.destroy();throw transportError();
 }finally{
  parts=[];input.off('error',onError);output.off('error',onError);output.off('close',onError);
 }
}
