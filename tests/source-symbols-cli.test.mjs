import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
const cli=path.resolve('bin/noteption.mjs');
function fixture(t){
 const home=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'noteption-symbols-cli-')));t.after(()=>fs.rmSync(home,{recursive:true,force:true}));
 const source=path.join(home,'source'),storage=path.join(home,'knowledge'),wiki=path.join(storage,'Projects/Catalog');
 for(const folder of[source,wiki,path.join(home,'.noteption')])fs.mkdirSync(folder,{recursive:true});
 fs.writeFileSync(path.join(home,'.noteption/config.json'),JSON.stringify({storage:{version:1,root:storage,kind:'directory',projectsRoot:'Projects',cheatsheetsRoot:'Cheatsheets',atlas:{enabled:false}}}));
 fs.writeFileSync(path.join(home,'.noteption/projects.json'),JSON.stringify([{id:'catalog',name:'Catalog',projectPath:source,wikiRoot:wiki,storageRoot:storage,central:true}]));
 const js='// façade 😀\r\nfunction privateRule(value) { return value; }\r\nexport function listItems() { return "RAW_DECLARATION_BODY"; }\r\nfunction outer() { function nested() {} return nested; }\r\nclass Box { public method() {} private stop() {} }\r\n';
 const rust='// outline\nfn private_rule() {}\npub fn list_items() { let _value = "RAW_DECLARATION_BODY"; }\nmod child { pub fn nested() {} }\nstruct Reader;\nimpl Reader {\n pub fn walk(&self) { fn local_step() {} }\n fn stop(&self) {}\n}\n';
 fs.writeFileSync(path.join(source,'api.ts'),js);fs.writeFileSync(path.join(source,'api.rs'),rust);
 return{home,source,js,rust,args:['--home',home,'--project-path',source]};
}
function run(args,options={}){return spawnSync(process.execPath,[cli,...args],{cwd:os.tmpdir(),encoding:'utf8',timeout:5000,...options});}
function parsed(result){assert.equal(result.status,0,result.stderr);return JSON.parse(result.stdout);}
function assertNavigation(value,f,file){
 assert.equal(value.engine,'source-symbol-locations-v1');assert.equal(value.root,f.source);assert.equal(value.file,file);assert.equal(value.coverage,'unverified');assert.equal(value.rootId,'source');assert.equal(value.ranked,false);assert.equal(value.evidence,false);assert.equal(value.binding,'syntax-declarations');assert.equal(typeof value.truncated,'boolean');assert.match(value.hash,/^[a-f0-9]{64}$/);assert.ok(!JSON.stringify(value).includes('RAW_DECLARATION_BODY'));
 for(const symbol of value.symbols){assert.equal(typeof symbol.name,'string');assert.ok(Number.isSafeInteger(symbol.start)&&symbol.start>0);assert.ok(Number.isSafeInteger(symbol.end)&&symbol.end>=symbol.start);assert.equal(typeof symbol.public,'boolean');assert.ok(symbol.owner===null||typeof symbol.owner==='string');if(typeof symbol.owner==='string'){assert.ok(symbol.owner.length<=256);assert.doesNotMatch(symbol.owner,/[\x00-\x1f\x7f]/);}}
}
test('symbols help advertises a query-free read-only command without inspecting user config or source',t=>{
 const f=fixture(t);
 const trap="import fs from 'node:fs'; const selected="+JSON.stringify(f.home)+"; for (const key of ['readFileSync','existsSync','statSync','lstatSync','realpathSync','readdirSync']) { const original=fs[key]; fs[key]=function(file,...args){if(String(file).startsWith(selected)||String(file).includes('/.noteption/'))throw new Error('help must not inspect config or source');return original.call(this,file,...args);}; }";
 const preload='data:text/javascript,'+encodeURIComponent(trap);
 for(const args of[['--help'],['symbols','--help'],['symbols','-h']]){
  const result=spawnSync(process.execPath,['--import',preload,cli,...args],{cwd:f.source,encoding:'utf8',timeout:5000});assert.equal(result.status,0,result.stderr);assert.match(result.stdout,/symbols/);
  if(args[0]==='symbols'){assert.match(result.stdout,/--file/);assert.match(result.stdout,/--budget/);assert.doesNotMatch(result.stdout,/--query/);}
 }
});
test('symbols returns JavaScript declaration locations without a query or source bodies',t=>{
 const f=fixture(t),result=parsed(run(['symbols','--file','api.ts',...f.args]));assertNavigation(result,f,'api.ts');
 assert.deepEqual(result.symbols.map(symbol=>symbol.name).sort(),['listItems','method','nested','outer','privateRule','stop']);
 const byName=Object.fromEntries(result.symbols.map(symbol=>[symbol.name,symbol]));
 assert.equal(byName.listItems.start,3);assert.equal(byName.listItems.public,true);assert.equal(byName.listItems.owner,null);assert.equal(byName.privateRule.public,false);assert.equal(byName.privateRule.owner,null);
 assert.deepEqual([byName.nested.start,byName.nested.end,byName.nested.owner],[4,4,'outer']);
 assert.deepEqual([byName.method.start,byName.method.end,byName.method.owner,byName.method.public],[5,5,'Box',true]);
 assert.deepEqual([byName.stop.start,byName.stop.end,byName.stop.owner,byName.stop.public],[5,5,'Box',false]);
 assert.equal(result.hash,createHash('sha256').update(f.js).digest('hex'));assert.ok(Buffer.byteLength(JSON.stringify(result))<=3000);
});
test('symbols selects a registered project by ID and exposes Rust methods and local syntax owners',t=>{
 const f=fixture(t),value=parsed(run(['symbols','--file','api.rs','--home',f.home,'--project','catalog']));assertNavigation(value,f,'api.rs');
 assert.deepEqual(value.symbols.map(symbol=>symbol.name).sort(),['list_items','local_step','nested','private_rule','stop','walk']);
 const byName=Object.fromEntries(value.symbols.map(symbol=>[symbol.name,symbol]));assert.equal(byName.list_items.public,true);assert.equal(byName.list_items.owner,null);assert.equal(byName.private_rule.public,false);assert.equal(byName.private_rule.owner,null);
 assert.equal(byName.nested.start,4);assert.equal(byName.nested.owner,null);
 for(const [name,line,visible]of[['walk',7,true],['stop',8,false]]){assert.equal(byName[name].start,line);assert.equal(byName[name].end,line);assert.match(byName[name].owner,/Reader/);assert.equal(byName[name].public,visible);}
 assert.equal(byName.local_step.start,7);assert.equal(byName.local_step.end,7);assert.match(byName.local_step.owner,/walk/);assert.equal(byName.local_step.public,false);
});
test('symbols rejects unsupported options, duplicate keys and conflicting selectors before lookup',t=>{
 const f=fixture(t);
 for(const extra of[['--query','anything'],['--format','numbered'],['--force'],['--dry-run'],['--scope','project'],['--limit','1'],['--symbol','listItems'],['--callees'],['--projectPath',f.source],['--help','--force']]){
  const result=run(['symbols','--file','api.ts',...f.args,...extra]);assert.notEqual(result.status,0,JSON.stringify(extra));assert.match(result.stderr,/--|argument|option/i);
 }
 for(const duplicate of[['--file','api.rs'],['--home',f.home],['--project-path',f.source],['--budget','3000','--budget','3000']]){const result=run(['symbols','--file','api.ts',...f.args,...duplicate]);assert.notEqual(result.status,0);assert.match(result.stderr,/duplicate/i);}
 const conflicting=run(['symbols','--file','api.ts',...f.args,'--project','catalog']);assert.notEqual(conflicting.status,0);assert.match(conflicting.stderr,/either|both|conflict|together/i);
 assert.notEqual(run(['symbols',...f.args]).status,0);assert.notEqual(run(['symbols','api.ts',...f.args]).status,0);
});
test('symbols preserves source ownership and rejects traversal, private paths and symlinks',t=>{
 const f=fixture(t),foreign=path.join(f.home,'foreign.ts');fs.writeFileSync(foreign,'export function outside() {}');fs.symlinkSync(foreign,path.join(f.source,'linked.ts'));fs.writeFileSync(path.join(f.source,'.hidden.ts'),'export function hidden() {}');fs.writeFileSync(path.join(f.source,'credentials.ts'),'export function secret() {}');
 for(const file of['../foreign.ts',foreign,'linked.ts','.hidden.ts','credentials.ts','missing.ts']){const result=run(['symbols','--file',file,...f.args]);assert.notEqual(result.status,0,file);assert.equal(result.stdout.trim(),'');}
});
test('unsupported source syntax remains unverified and returns no invented symbols',t=>{
 const f=fixture(t);fs.writeFileSync(path.join(f.source,'notes.md'),'# Context\nRAW_DECLARATION_BODY\n');fs.writeFileSync(path.join(f.source,'script.py'),'def hidden():\n    return "RAW_DECLARATION_BODY"\n');
 for(const file of['notes.md','script.py']){const value=parsed(run(['symbols','--file',file,...f.args]));assertNavigation(value,f,file);assert.deepEqual(value.symbols,[]);}
});
test('symbols enforces byte and declaration caps without turning truncation into coverage proof',t=>{
 const f=fixture(t);fs.writeFileSync(path.join(f.source,'many.ts'),Array.from({length:100},(_,i)=>`export function function_${i}() { return "RAW_DECLARATION_BODY"; }`).join('\n'));
 for(const budget of[1500,3000,6000]){const result=run(['symbols','--file','many.ts',...f.args,'--budget',String(budget)]),value=parsed(result);assertNavigation(value,f,'many.ts');assert.ok(Buffer.byteLength(result.stdout.trim())<=budget);assert.ok(value.symbols.length<=64);assert.equal(value.truncated,true);}
 for(const budget of['0','-1','NaN','not-a-number','24001'])assert.notEqual(run(['symbols','--file','many.ts',...f.args,'--budget',budget]).status,0);
});
test('symbols reads only and leaves the selected profile and source inventory unchanged',t=>{
 const f=fixture(t);const inventory=()=>Object.fromEntries(fs.readdirSync(f.source).sort().map(name=>[name,createHash('sha256').update(fs.readFileSync(path.join(f.source,name))).digest('hex')]));
 const config=path.join(f.home,'.noteption/config.json'),registry=path.join(f.home,'.noteption/projects.json'),beforeConfig=fs.readFileSync(config),beforeRegistry=fs.readFileSync(registry),before=inventory();
 parsed(run(['symbols','--file','api.ts',...f.args]));assert.deepEqual(fs.readFileSync(config),beforeConfig);assert.deepEqual(fs.readFileSync(registry),beforeRegistry);assert.deepEqual(inventory(),before);assert.deepEqual(fs.readdirSync(path.join(f.home,'.noteption')).sort(),['config.json','projects.json']);
});
