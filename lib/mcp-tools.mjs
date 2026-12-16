import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import { inspectSource, readSourceRange, sourceRangeBudgetDetails, retrieveMemory, lookupPreparedNavigation } from './retrieval.mjs';

const string = {type:'string',minLength:1,maxLength:2048};
const sourceFile = {...string,description:'Path relative to the connected source root, for example src/main.ts.'};
const budget = {type:'integer',minimum:1500,maximum:24000};
const annotations={readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:false};
const definitions=[
  {name:'source_symbols',description:'Locate unread JS/TS/Rust declarations in one source file. Syntax metadata is not body evidence or exhaustive coverage.',inputSchema:{type:'object',properties:{file:sourceFile,budget},required:['file'],additionalProperties:false}},
  {name:'source_read',description:'Read exact source rows, or a full exact top-level symbol and optional same-file helper candidates, in one request. Without file, symbol requires a prepared snapshot; no automatic build. Default 12000 bytes. Syntax coverage and answers remain unverified.',inputSchema:{type:'object',properties:{file:sourceFile,symbol:{type:'string',pattern:'^[$A-Z_a-z][\\w$]*$',maxLength:128},callees:{type:'boolean'},start:{type:'integer',minimum:1},end:{type:'integer',minimum:1},expectedHash:{type:'string',pattern:'^[a-f0-9]{64}$'},budget:{...budget,default:12000}},required:[],oneOf:[{required:['file','start','end'],not:{anyOf:[{required:['symbol']},{required:['callees']}]}},{required:['symbol'],not:{anyOf:[{required:['start']},{required:['end']}]}}],additionalProperties:false}},
  {name:'retrieve_evidence',description:'Find original evidence for the full question, preserving all facets. Inspect partial coverage; unranked helper bindings remain unverified. For targeted edits use mixed mode with file; sourceKnowledgeNavigation locates unread documents explicitly referencing that file. Known-file edits: reuse source originals and read linked documents. Missing verification there is unknown; do not search unrelated documents to prove absence. Expand for explicit scope or relevant dependencies.',inputSchema:{type:'object',properties:{query:string,mode:{type:'string',enum:['auto','code','knowledge','mixed']},file:sourceFile,symbol:string,callees:{type:'boolean'},projectMap:{type:'boolean'},scope:{type:'string',enum:['project','cheatsheet']},budget,limit:{type:'integer',minimum:1,maximum:10}},required:['query'],additionalProperties:false}},
  {name:'source_navigation',description:'Optionally locate a file or declaration using a short identifier or path query in an already prepared snapshot. Returns unread, unverified locations only; use source_read with expectedHash for bodies. If unavailable, use direct source or memory tools.',inputSchema:{type:'object',properties:{query:string,budget:{type:'integer',minimum:384,maximum:12000,default:4000}},required:['query'],additionalProperties:false}}
].map(tool=>({...tool,annotations}));

function validate(schema,args) {
  if(!args||typeof args!=='object'||Array.isArray(args))throw new Error('Invalid tool arguments');
  for(const key of schema.required)if(!Object.hasOwn(args,key))throw new Error('Missing tool argument');
  for(const [key,value] of Object.entries(args)) {
    if(!Object.hasOwn(schema.properties,key))throw new Error('Unknown tool argument');
    const rule=schema.properties[key];
    if(rule.type==='integer'?!Number.isSafeInteger(value):typeof value!==rule.type)throw new Error('Invalid tool argument type');
    if(rule.enum&&!rule.enum.includes(value))throw new Error('Invalid tool argument value');
    if(rule.minimum!==undefined&&value<rule.minimum||rule.maximum!==undefined&&value>rule.maximum)throw new Error('Tool argument outside bounds');
    if(rule.minLength!==undefined&&(!value.trim()||value.length<rule.minLength)||rule.maxLength!==undefined&&value.length>rule.maxLength||rule.pattern&&!new RegExp(rule.pattern).test(value))throw new Error('Invalid tool argument value');
  }
}

/** Startup binds authority; models cannot select a profile or project. */
export function createReadOnlyTools(options={}) {
  if(typeof options.home!=='string'||!options.home||Boolean(options.project)===Boolean(options.projectPath))throw new Error('Explicit home and exactly one project selector required');
  const home=fs.realpathSync(options.home);
  if(!fs.statSync(home).isDirectory())throw new Error('Profile is not a directory');
  const binding={home};
  if(options.projectPath) {
    if(typeof options.projectPath!=='string')throw new Error('Invalid project path');
    binding.projectPath=fs.realpathSync(options.projectPath);
    if(!fs.statSync(binding.projectPath).isDirectory())throw new Error('Project is not a directory');
  } else {
    if(typeof options.project!=='string'||!options.project.trim()||options.project.length>128)throw new Error('Invalid project selector');
    binding.project=options.project;
  }
  const registry=path.join(home,'.noteption','projects.json');
  const registryHash=()=>{const stat=fs.lstatSync(registry);if(!stat.isFile()||stat.isSymbolicLink()||stat.size>1048576)throw new Error('Invalid registry');return createHash('sha256').update(fs.readFileSync(registry)).digest('hex');};
  const pinnedRegistry=registryHash();
  const handlers={source_symbols:inspectSource,source_read:readSourceRange,retrieve_evidence:retrieveMemory,source_navigation:lookupPreparedNavigation};
  return {
    listTools:()=>structuredClone(definitions),
    callTool(name,args={}) {
      try {
        const definition=definitions.find(tool=>tool.name===name);
        if(!definition)throw new Error('Unknown tool');
        validate(definition.inputSchema,args);
        if(registryHash()!==pinnedRegistry)throw new Error('Project registration changed; restart server');
        const result=handlers[name]({...(name==='source_read'?{budget:12000}:name==='source_navigation'?{budget:4000}:{}),...args,...binding,...(name==='retrieve_evidence'?{format:'numbered'}:{})});
        if(registryHash()!==pinnedRegistry)throw new Error('Project registration changed; restart server');
        return {content:[{type:'text',text:JSON.stringify(result)}]};
      } catch(error) {
        const details=sourceRangeBudgetDetails(error);
        if(details){
          try {
            if(registryHash()===pinnedRegistry){
              const suggestedBudget=details.requiredBytes<=details.maxBudget?Math.ceil(details.requiredBytes/1000)*1000:null;
              return {isError:true,content:[{type:'text',text:JSON.stringify({error:{...details,suggestedBudget,retry:suggestedBudget===null?'narrow_range':'increase_budget'}})}]};
            }
          } catch {} // A changed/unreadable profile keeps the generic error.
        }
        return {isError:true,content:[{type:'text',text:'Read-only request failed. Check arguments, registration, file availability, snapshot hash and byte budget.'}]};
      }
    }
  };
}
