#!/usr/bin/env node
import {parseHookArguments} from '../lib/hook-navigation.mjs';
import {readPromptInput,promptEvidenceContext} from '../lib/hook-evidence.mjs';

const args=process.argv.slice(2),prefetch=args.filter(arg=>arg==='--prefetch').length;
const projectMaps=args.filter(arg=>arg==='--project-map').length;
const activationArgs=args.filter(arg=>arg!=='--prefetch'&&arg!=='--project-map');
let context=null;
if(prefetch===1&&projectMaps<=1){
 const options=parseHookArguments(['UserPromptSubmit',...activationArgs]);
 if(options.profileValid){
  const payload=await readPromptInput(process.stdin);
  context=promptEvidenceContext(payload,{home:options.home,...(projectMaps===1?{projectMap:true}:{})});
 }
}
if(context){
 const output=process.env.PLUGIN_DATA?{systemMessage:'NOTEPTION:ACTIVE',hookSpecificOutput:{hookEventName:'UserPromptSubmit',additionalContext:context}}:context;
 process.stdout.write(typeof output==='string'?output:JSON.stringify(output));
}else{
 process.argv.splice(2,process.argv.length-2,'UserPromptSubmit',...activationArgs);
 await import('./noteption-activate.js');
}
