#!/usr/bin/env node
// Experimental and opt-in: no manifest enables this hook by default.
const MAX_INPUT_BYTES=64*1024;
const reason='Review the original request and every added claim against already-visible originals. Check each requested part is explained, with premise citations attached in the same point. Explain cited behavior, including surrounding guards and transforms; quoting an expression alone may leave its mechanism unexplained. Correct omissions or unsupported claims without speculative extras. Reuse visible originals; do not reread identical text just for this check. If evidence is missing, report that limit rather than guessing.';

if(process.argv.length!==3||process.argv[2]!=='--review'){
 process.stdout.write('{}');
}else{
 let bytes=0,finished=false;
 const chunks=[];
 const finish=value=>{
  if(finished)return;
  finished=true;
  chunks.length=0;
  process.stdout.write(JSON.stringify(value));
  process.stdin.destroy();
 };
 process.stdin.on('data',chunk=>{
  if(finished)return;
  bytes+=chunk.length;
  if(bytes>MAX_INPUT_BYTES){finish({});return;}
  chunks.push(chunk);
 });
 process.stdin.on('error',()=>finish({}));
 process.stdin.on('end',()=>{
  if(finished)return;
  try{
   const text=new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks,bytes));
   const value=JSON.parse(text);
   const eligible=value&&!Array.isArray(value)&&typeof value==='object'
    &&value.hook_event_name==='Stop'&&value.stop_hook_active===false
    &&typeof value.last_assistant_message==='string'&&value.last_assistant_message.trim().length>0;
   finish(eligible?{decision:'block',reason}:{});
  }catch{finish({});}
 });
}
