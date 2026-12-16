import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

import {buildPreparedNavigation} from '../lib/retrieval.mjs';

const cli=fileURLToPath(new URL('../bin/noteption.mjs',import.meta.url));
const run=(args,input='')=>spawnSync(process.execPath,[cli,'mcp',...args],{encoding:'utf8',input,timeout:15000});
function fixture(t){
 const home=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'noteption-mcp-cli-')));t.after(()=>fs.rmSync(home,{recursive:true,force:true}));
 const root=path.join(home,'knowledge'),wiki=path.join(root,'Projects/Example'),source=path.join(home,'source'),profile=path.join(home,'.noteption');
 for(const dir of [wiki,source,profile,path.join(root,'Cheatsheets')])fs.mkdirSync(dir,{recursive:true});
 fs.writeFileSync(path.join(profile,'config.json'),JSON.stringify({storage:{version:1,root,kind:'directory',projectsRoot:'Projects',cheatsheetsRoot:'Cheatsheets',atlas:{enabled:false}}}));
 fs.writeFileSync(path.join(profile,'projects.json'),JSON.stringify([{id:'p1',name:'Example',slug:'example',projectPath:source,wikiRoot:wiki,storageRoot:root,central:true}]));
 fs.writeFileSync(path.join(wiki,'Runbook.md'),'# Backup\n\nSnapshot backup preserves project data.\n');
 fs.writeFileSync(path.join(source,'example.mjs'),'export function example() { return 42; }\n');
 return {home,source};
}
test('mcp accepts only sole help or explicit home and one project selector',()=>{
 for(const flag of ['--help','-h']){
  const result=run([flag]);assert.equal(result.status,0,result.stderr);assert.match(result.stdout,/Usage: noteption mcp/);assert.equal(result.stderr,'');
 }
 for(const args of [[],['--home','/missing'],['--project','p1'],['--home','/missing','--project','p1','--project-path','/missing'],['--home','x','--home','x','--project','p1'],['--home','x','--project','p1','--project','p1'],['--home','x','--project-path','x','--project-path','x'],['--home','x','--project','p1','--extra','x'],['--home','x','--project','p1','positional'],['--home','x','--project'],['--home','--project','p1'],['--home','x','--project','p1','--help'],['--home','x','--project','p1','-h']]){
  const result=run(args);assert.notEqual(result.status,0,JSON.stringify(args));assert.equal(result.stdout,'');assert.match(result.stderr,/error:/);
 }
});
test('mcp startup failures are stderr only',()=>{
 const result=run(['--home',path.join(os.tmpdir(),'noteption-mcp-missing-profile'),'--project','missing']);
 assert.notEqual(result.status,0);assert.equal(result.stdout,'');assert.match(result.stderr,/error:/);
});
test('mcp subprocess initializes, lists and calls bounded read-only tools',t=>{
 const f=fixture(t);buildPreparedNavigation({home:f.home,project:'p1'});
 const messages=[
  {jsonrpc:'2.0',id:1,method:'initialize',params:{protocolVersion:'2025-11-25',capabilities:{},clientInfo:{name:'cli-test',version:'1'}}},
  {jsonrpc:'2.0',method:'notifications/initialized'},
  {jsonrpc:'2.0',id:2,method:'tools/list'},
  {jsonrpc:'2.0',id:3,method:'ping'},
  {jsonrpc:'2.0',id:4,method:'tools/call',params:{name:'source_symbols',arguments:{file:'example.mjs'}}},
  {jsonrpc:'2.0',id:5,method:'tools/call',params:{name:'source_read',arguments:{file:'example.mjs',start:1,end:1}}},
  {jsonrpc:'2.0',id:7,method:'tools/call',params:{name:'source_navigation',arguments:{query:'example'}}},
  {jsonrpc:'2.0',id:6,method:'tools/call',params:{name:'retrieve_evidence',arguments:{query:'Snapshot backup',mode:'knowledge'}}},
 ];
 for(const selector of [['--project','p1'],['--project-path',f.source]]){
  const result=run(['--home',f.home,...selector],messages.map(JSON.stringify).join('\n')+'\n');
  assert.equal(result.status,0,result.stderr);assert.equal(result.stderr,'');
  const replies=result.stdout.trim().split('\n').map(line=>JSON.parse(line));
  assert.deepEqual(replies.map(reply=>reply.id),[1,2,3,4,5,7,6]);assert.equal(replies[0].result.serverInfo.name,'noteption');
  assert.deepEqual(replies[1].result.tools.map(tool=>tool.name),['source_symbols','source_read','retrieve_evidence','source_navigation']);assert.deepEqual(replies[2].result,{});
  for(const reply of replies.slice(3)){
   assert.notEqual(reply.result.isError,true,JSON.stringify(reply));
   assert.doesNotThrow(()=>JSON.parse(reply.result.content[0].text));
  }
  assert.match(replies[3].result.content[0].text,/example/);
  assert.match(replies[4].result.content[0].text,/return 42/);
  const navigation=JSON.parse(replies[5].result.content[0].text);assert.equal(navigation.files[0].file,'example.mjs');assert.equal(navigation.evidence,false);assert.equal(replies[5].result.content[0].text.includes('return 42'),false);
  assert.match(replies[6].result.content[0].text,/Snapshot backup/);
 }
 assert.deepEqual(fs.readdirSync(f.source),['example.mjs']);
});
