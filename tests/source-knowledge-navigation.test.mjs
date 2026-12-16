import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {createReadOnlyTools} from '../lib/mcp-tools.mjs';
import {retrieveMemory} from '../lib/retrieval.mjs';

function fixture(t) {
  const home=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'noteption-edit-links-')));
  t.after(()=>fs.rmSync(home,{recursive:true,force:true}));
  const root=path.join(home,'knowledge'),wiki=path.join(root,'Projects/P'),source=path.join(home,'source');
  for(const dir of [wiki,path.join(source,'src'),path.join(home,'.noteption')])fs.mkdirSync(dir,{recursive:true});
  fs.writeFileSync(path.join(source,'src/save.ts'),'// 상한 수정\nexport function capValue(value) { return Math.min(10, value); }\n');
  fs.writeFileSync(path.join(home,'.noteption/projects.json'),JSON.stringify([{id:'p',name:'P',projectPath:source,wikiRoot:wiki,storageRoot:root}]));
  return {home,source,wiki,root,args:{home,projectPath:source,query:'상한 수정',file:'src/save.ts',mode:'mixed',format:'numbered',budget:6000}};
}

test('a targeted edit finds an explicitly connected rule despite no shared query words',t=>{
  const f=fixture(t);
  for(let i=0;i<15;i++)fs.writeFileSync(path.join(f.wiki,`00 Noise ${i}.md`),'# Background\nUnrelated material.');
  const decision=path.join(f.wiki,'Decision.md');
  fs.writeFileSync(decision,'# Bounds contract\n\nImplementation: `src/save.ts`.\nKeep minimum: 1 while changing the upper bound.\n');
  const before=fs.readFileSync(path.join(f.source,'src/save.ts'),'utf8');
  const result=retrieveMemory(f.args),nav=result.sourceKnowledgeNavigation;
  assert.ok(nav,'the source path should lead to a linked document even without a lexical hit');
  assert.equal(nav.evidence,false);assert.equal(nav.ranked,false);
  assert.equal(nav.selection,'explicit-source-reference');assert.equal(nav.sourceFile,'src/save.ts');
  assert.deepEqual(nav.files,[{rootId:'wiki',relativePath:'Decision.md',referenceLine:3}]);
  const rule=fs.readFileSync(path.join(result.roots.wiki,nav.files[0].relativePath),'utf8');
  assert.match(rule,/Keep minimum: 1/,'the agent can open the actual rule before editing');
  assert.equal(result.status,'MATCH');assert.equal(result.answerVerified,false);
  assert.ok(result.results.every(row=>row.kind==='code'));
  assert.equal(fs.readFileSync(path.join(f.source,'src/save.ts'),'utf8'),before,'lookup does not modify code');
});

test('only exact eligible references are listed; examples, comments and other scopes stay excluded',t=>{
  const f=fixture(t);
  fs.writeFileSync(path.join(f.wiki,'Links.md'),'# Links\n\n[implementation](src/save.ts#L2)\n[[src/save.ts|implementation]]\n');
  fs.writeFileSync(path.join(f.wiki,'Wrong.md'),'# Other\n`other/save.ts` `src/save.ts.bak`\n`src/<!-- example -->save.ts`\n```md\n`src/save.ts`\n```\n<!--\n`src/save.ts`\n-->\n');
  fs.writeFileSync(path.join(f.wiki,'Archived.md'),'---\nstatus: archived\n---\n`src/save.ts`');
  fs.writeFileSync(path.join(f.wiki,'Metadata.md'),'---\nsource: `src/save.ts`\n---\nNo reference.');
  fs.writeFileSync(path.join(f.wiki,'.hidden.md'),'`src/save.ts`');
  const outside=path.join(f.home,'outside.md');fs.writeFileSync(outside,'`src/save.ts`');
  fs.symlinkSync(outside,path.join(f.wiki,'Symlink.md'));
  fs.mkdirSync(path.join(f.root,'Cheatsheets'));fs.writeFileSync(path.join(f.root,'Cheatsheets/Unlinked.md'),'`src/save.ts`');
  const result=retrieveMemory(f.args);
  assert.deepEqual(result.sourceKnowledgeNavigation.files,[{rootId:'wiki',relativePath:'Links.md',referenceLine:3}]);
  assert.doesNotMatch(JSON.stringify(result.sourceKnowledgeNavigation),/Wrong|Archived|Metadata|hidden|Symlink|Unlinked|outside/);
});

test('optional links preserve code originals and response budgets without extra document reads',t=>{
  const f=fixture(t),doc=path.join(f.wiki,'Decision.md');fs.writeFileSync(doc,'# Policy\n`src/save.ts`\nKeep minimum: 1.');
  assert.equal(retrieveMemory({...f.args,mode:'code'}).sourceKnowledgeNavigation,undefined);
  assert.equal(retrieveMemory({...f.args,mode:'auto'}).sourceKnowledgeNavigation,undefined);
  for(const budget of [1500,2500,6000]){
    const read=fs.readFileSync;let reads=0;
    fs.readFileSync=function(file,...rest){if(String(file)===doc)reads++;return read.call(this,file,...rest);};
    let result;try{result=retrieveMemory({...f.args,budget});}finally{fs.readFileSync=read;}
    const code=retrieveMemory({...f.args,mode:'code',budget});
    assert.deepEqual(result.results,code.results,'optional navigation must not replace selected originals');
    assert.equal(reads,1,'reuse the already bounded knowledge scan');
    assert.ok(Buffer.byteLength(JSON.stringify(result))<=budget);
  }
});

test('linked-document hints are capped and cannot turn a MISS into verified evidence',t=>{
  const f=fixture(t);
  for(let i=0;i<7;i++)fs.writeFileSync(path.join(f.wiki,`Rule ${i}.md`),'# Rule\n`src/save.ts`');
  const result=retrieveMemory({...f.args,query:'zzmissingzz'});
  assert.equal(result.status,'MISS');assert.equal(result.answerVerified,false);
  assert.equal(result.sourceKnowledgeNavigation.files.length,4);
  assert.equal(result.sourceKnowledgeNavigation.truncated,true);
  assert.ok(Buffer.byteLength(JSON.stringify(result.sourceKnowledgeNavigation))<=768);
});


test('CLI and bound MCP expose the same linked documents for targeted edits',t=>{
  const f=fixture(t);fs.writeFileSync(path.join(f.wiki,'Decision.md'),'# Policy\n`src/save.ts`\nKeep minimum: 1.');
  const cli=spawnSync(process.execPath,['bin/noteption.mjs','retrieve','--home',f.home,'--project-path',f.source,'--mode','mixed','--file','src/save.ts','--query',f.args.query,'--format','numbered'],{encoding:'utf8'});
  assert.equal(cli.status,0,cli.stderr);
  const tools=createReadOnlyTools({home:f.home,projectPath:f.source});
  const response=tools.callTool('retrieve_evidence',{query:f.args.query,mode:'mixed',file:'src/save.ts'});
  assert.equal(response.isError,undefined);
  assert.deepEqual(JSON.parse(response.content[0].text).sourceKnowledgeNavigation,JSON.parse(cli.stdout).sourceKnowledgeNavigation);
});

test('existing work-record prose paths and line anchors also connect without basename guesses',t=>{
  const f=fixture(t);
  fs.writeFileSync(path.join(f.wiki,'Work Record.md'),'# Changes\n\n- src/save.ts: version one schema.\n');
  fs.writeFileSync(path.join(f.wiki,'Issue.md'),'# Issue\n\nReview src/save.ts:46 before changing behavior.\n');
  fs.writeFileSync(path.join(f.wiki,'Wrong.md'),'other/src/save.ts src/save.ts.bak src/save.tsx https://example.org/src/save.ts');
  const files=retrieveMemory(f.args).sourceKnowledgeNavigation.files;
  assert.deepEqual(files.map(x=>x.relativePath).sort(),['Issue.md','Work Record.md']);
  assert.ok(files.every(x=>x.referenceLine===3));
});
