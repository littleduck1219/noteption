import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';

const repository=path.resolve('.');
function fixture(t,profileName='profile'){
 const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'noteption-registered-')));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const source=path.join(root,'source'),home=path.join(root,profileName),knowledge=path.join(root,'knowledge'),wiki=path.join(knowledge,'Projects/Example');
 for(const dir of [source,path.join(home,'.noteption'),wiki])fs.mkdirSync(dir,{recursive:true});
 const project={id:'p1',name:'Example',projectPath:source,wikiRoot:wiki,storageRoot:knowledge,central:true};
 const registry=path.join(home,'.noteption/projects.json');
 fs.writeFileSync(registry,JSON.stringify([project]));
 fs.writeFileSync(path.join(home,'.noteption/config.json'),JSON.stringify({storage:{version:1,root:knowledge,kind:'directory',projectsRoot:'Projects',cheatsheetsRoot:'Cheatsheets',atlas:{enabled:false}}}));
 for(const [file,text] of Object.entries({'retry.ts':'PRIVATE_CODE_BODY','theme.css':'PRIVATE_STYLE_BODY','checks.md':'PRIVATE_CHECK_BODY','archive.md':'PRIVATE_HISTORY_BODY','decision.md':'PRIVATE_DECISION_BODY'}))fs.writeFileSync(path.join(source,file),text);
 fs.writeFileSync(path.join(source,'.env'),'PRIVATE_ENV_BODY');fs.writeFileSync(path.join(source,'credentials.json'),'PRIVATE_CREDENTIAL_BODY');
 return {root,source,home,wiki,registry,project};
}
function activate(f,args=['--home',f.home],entry='noteption-prompt-submit.js',plugin=repository){
 const run=spawnSync(process.execPath,[path.join(plugin,'hooks',entry),...args],{cwd:f.source,encoding:'utf8',env:{...process.env,PLUGIN_DATA:'registered-navigation-test'}});
 assert.equal(run.status,0,run.stderr);const payload=JSON.parse(run.stdout);
 const context=payload.hookSpecificOutput.additionalContext;assert.ok(Buffer.byteLength(context)<1800);assert.doesNotMatch(context,/PRIVATE_|credentials\.json|\.env/);
 return {context,event:payload.hookSpecificOutput.hookEventName};
}
function map(context){
 const line=context.split('\n').find(x=>x.startsWith('Source paths (partial depth 2) under '));
 return line?JSON.parse(line.slice(line.indexOf(': {')+2,-1)):null;
}
for(const [entry,event] of [['noteption-session-start.js','SessionStart'],['noteption-prompt-submit.js','UserPromptSubmit']]){
 test(`${event} recognizes a registered markerless source without document preloading`,t=>{
  const f=fixture(t),r=activate(f,undefined,entry);assert.equal(r.event,event);assert.ok(map(r.context));
  assert.ok(map(r.context).files.includes('retry.ts'));assert.ok(map(r.context).files.includes('decision.md'));assert.ok(map(r.context).files.length<=6);
  assert.ok(r.context.includes(f.home));
 });
}
test('direct activation supports first-flag and explicit-event profile forms',t=>{
 const f=fixture(t);
 for(const args of [['--home',f.home],['UserPromptSubmit','--home',f.home]]){
  const r=activate(f,args,'noteption-activate.js');assert.equal(r.event,args[0]==='--home'?'SessionStart':'UserPromptSubmit');assert.ok(map(r.context));
 }
});
test('unregistered and ambiguous directories remain unlisted',t=>{
 const f=fixture(t);for(const value of [[],[f.project,{...f.project,id:'p2'}]]){fs.writeFileSync(f.registry,JSON.stringify(value));assert.equal(map(activate(f).context),null);}
});
test('invalid registry metadata and symlink registry paths fail closed',t=>{
 const f=fixture(t);
 for(const value of ['not JSON','{}',JSON.stringify([{projectPath:f.source}]),' '.repeat(1_048_577)]){fs.writeFileSync(f.registry,value);assert.equal(map(activate(f).context),null);}
 fs.writeFileSync(path.join(f.root,'elsewhere.json'),JSON.stringify([f.project]));fs.rmSync(f.registry);fs.symlinkSync(path.join(f.root,'elsewhere.json'),f.registry);assert.equal(map(activate(f).context),null);
 fs.rmSync(f.registry);fs.rmSync(path.join(f.home,'.noteption'),{recursive:true});fs.mkdirSync(path.join(f.root,'elsewhere'));fs.writeFileSync(path.join(f.root,'elsewhere/projects.json'),JSON.stringify([f.project]));fs.symlinkSync(path.join(f.root,'elsewhere'),path.join(f.home,'.noteption'),'dir');assert.equal(map(activate(f).context),null);
});
test('invalid explicit profile omits retrieval example instead of using the default profile',t=>{
 const f=fixture(t);fs.writeFileSync(path.join(f.source,'package.json'),'{}');
 for(const args of [['--home'],['--home',path.join(f.root,'missing')],['--home',f.home,'--home',f.home],['--unknown',f.home]]){
  const r=activate(f,args);assert.ok(map(r.context),'source marker fast path remains usable');assert.match(r.context,/profile.*unavailable/i);assert.doesNotMatch(r.context,/retrieve --format/);
 }
});
test('a selected configuration home never becomes an inventory root',t=>{
 const f=fixture(t);fs.writeFileSync(path.join(f.home,'package.json'),'{}');fs.writeFileSync(f.registry,JSON.stringify([{...f.project,projectPath:f.home}]));
 const r=activate({...f,source:f.home});assert.equal(map(r.context),null);
});
test('long explicit profiles omit memory guidance without truncating or selecting default',t=>{
 const f=fixture(t);let home=f.root;for(let i=0;i<5;i++)home=path.join(home,'profile-'+('연결'.repeat(28)));fs.mkdirSync(home,{recursive:true});
 fs.writeFileSync(path.join(f.source,'package.json'),'{}');const r=activate(f,['--home',home]);assert.match(r.context,/profile.*unavailable/i);assert.doesNotMatch(r.context,/retrieve --format/);assert.ok(!r.context.includes(home.slice(0,200)));
});
test('literal profile arguments in raw executable guidance use the selected isolated profile',t=>{
 const f=fixture(t,"profile $(touch HOME_BAD) `touch TICK_BAD` ' 문서");fs.writeFileSync(path.join(f.wiki,'Rule.md'),'# Rule\nUNIQUE_PROFILE_NEEDLE belongs to the selected profile.\n');
 const r=activate(f);const line=r.context.split('\n').find(x=>x.startsWith('Memory/history/relations: '));assert.ok(line);assert.ok(line.includes('--home '));
 let command=line.slice('Memory/history/relations: '.length,line.lastIndexOf('; repeat --query'));
 command=command.replace('--query <full question>',"--query 'UNIQUE_PROFILE_NEEDLE'").replace('--project-path <project> (or --project <ID>)','--project p1');
 assert.ok(command.includes(f.home.replaceAll("'","'\\''")));
 const run=spawnSync('/bin/bash',['--noprofile','--norc','-c',command],{cwd:f.source,encoding:'utf8'});assert.equal(run.status,0,run.stderr);const answer=JSON.parse(run.stdout);assert.equal(answer.project.id,'p1');assert.ok(answer.results.some(x=>x.path===path.join(f.wiki,'Rule.md')));
 assert.equal(fs.existsSync(path.join(f.source,'HOME_BAD')),false);assert.equal(fs.existsSync(path.join(f.source,'TICK_BAD')),false);
});

test('the actual OS home and filesystem root stay unlisted under a different selected profile',t=>{
 const f=fixture(t);
 for(const source of [fs.realpathSync(os.homedir()),path.parse(f.source).root]){fs.writeFileSync(f.registry,JSON.stringify([{...f.project,projectPath:source}]));assert.equal(map(activate({...f,source}).context),null);}
});
test('raw executable binary locator treats shell metacharacters literally',t=>{
 const f=fixture(t),plugin=path.join(f.root,"plugin $(touch BIN_BAD) `touch BIN_TICK_BAD` ' 文書");fs.mkdirSync(plugin);
 for(const dir of ['hooks','lib','bin'])fs.cpSync(path.join(repository,dir),path.join(plugin,dir),{recursive:true});
 fs.copyFileSync(path.join(repository,'package.json'),path.join(plugin,'package.json'));fs.symlinkSync(path.join(repository,'node_modules'),path.join(plugin,'node_modules'),'dir');
 fs.writeFileSync(path.join(f.wiki,'Rule.md'),'# Rule\nUNIQUE_PROFILE_NEEDLE belongs to selected profile.\n');
 const r=activate(f,undefined,'noteption-session-start.js',plugin);const line=r.context.split('\n').find(x=>x.startsWith('Memory/history/relations: '));assert.ok(line);assert.ok(line.includes('--home '));
 let command=line.slice('Memory/history/relations: '.length,line.lastIndexOf('; repeat --query'));
 command=command.replace('--query <full question>',"--query 'UNIQUE_PROFILE_NEEDLE'").replace('--project-path <project> (or --project <ID>)','--project p1');
 const run=spawnSync('/bin/bash',['--noprofile','--norc','-c',command],{cwd:f.source,encoding:'utf8'});assert.equal(run.status,0,run.stderr);assert.equal(JSON.parse(run.stdout).project.id,'p1');
 assert.equal(fs.existsSync(path.join(f.source,'BIN_BAD')),false);assert.equal(fs.existsSync(path.join(f.source,'BIN_TICK_BAD')),false);
});
test('registered navigation never follows a symlink directory into unrelated paths',t=>{
 const f=fixture(t);fs.mkdirSync(path.join(f.root,'outside'));fs.writeFileSync(path.join(f.root,'outside','leak.ts'),'PRIVATE_LINK_BODY');fs.symlinkSync(path.join(f.root,'outside'),path.join(f.source,'outside'),'dir');
 const r=activate(f);assert.ok(map(r.context));assert.doesNotMatch(r.context,/outside|leak\.ts/);
});

test('marked-source fast path performs no registry read and survives unavailable profile metadata',async t=>{
 const {currentSourceNavigation}=await import('../lib/hook-navigation.mjs');const f=fixture(t);fs.writeFileSync(path.join(f.source,'package.json'),'{}');
 const open=fs.openSync;let reads=0;fs.openSync=function(...args){reads++;throw new Error('registry open forbidden');};
 try{const result=currentSourceNavigation({cwd:f.source,home:f.home,actualHome:f.root});assert.ok(result);assert.equal(reads,0);assert.ok(currentSourceNavigation({cwd:f.source,home:null,profileValid:false,actualHome:f.root}));assert.equal(reads,0);}finally{fs.openSync=open;}
});
test('registry matching does not stat unrelated project registrations',async t=>{
 const {currentSourceNavigation}=await import('../lib/hook-navigation.mjs');const f=fixture(t),unrelated=path.join(f.root,'unrelated-project');fs.writeFileSync(f.registry,JSON.stringify([{...f.project,id:'other',projectPath:unrelated},f.project]));
 const realpath=fs.realpathSync;let unrelatedProbes=0;fs.realpathSync=function(file,...args){if(String(file).startsWith(unrelated)){unrelatedProbes++;throw new Error('unrelated path forbidden');}return realpath.call(this,file,...args);};
 try{assert.ok(currentSourceNavigation({cwd:f.source,home:f.home,actualHome:f.root}));assert.equal(unrelatedProbes,0);}finally{fs.realpathSync=realpath;}
});
test('registry row cap and replacement during reading fail closed',async t=>{
 const {currentSourceNavigation}=await import('../lib/hook-navigation.mjs');const f=fixture(t);fs.writeFileSync(f.registry,JSON.stringify([f.project,...Array.from({length:5000},(_,i)=>({projectPath:'/unrelated-'+i}))]));assert.equal(currentSourceNavigation({cwd:f.source,home:f.home,actualHome:f.root}),null);
 fs.writeFileSync(f.registry,JSON.stringify([f.project]));const read=fs.readSync;let replaced=false;
 fs.readSync=function(...args){const n=read.apply(this,args);if(!replaced){replaced=true;fs.renameSync(f.registry,f.registry+'.old');fs.writeFileSync(f.registry,JSON.stringify([f.project]));}return n;};
 try{assert.equal(currentSourceNavigation({cwd:f.source,home:f.home,actualHome:f.root}),null);}finally{fs.readSync=read;}
});

test('in-place registry change between final fd and pathname checks fails closed',async t=>{
 const {currentSourceNavigation}=await import('../lib/hook-navigation.mjs');const f=fixture(t),stat=fs.lstatSync;let checks=0;
 fs.lstatSync=function(file,...args){if(String(file)===f.registry&&++checks===2)fs.writeFileSync(f.registry,'[]');return stat.call(this,file,...args);};
 try{assert.equal(currentSourceNavigation({cwd:f.source,home:f.home,actualHome:f.root}),null);assert.equal(fs.readFileSync(f.registry,'utf8'),'[]');}finally{fs.lstatSync=stat;}
});
