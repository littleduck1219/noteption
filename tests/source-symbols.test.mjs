import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import * as api from '../lib/retrieval.mjs';
function fixture(t){
 const home=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'noteption-symbol-inspect-')));t.after(()=>fs.rmSync(home,{recursive:true,force:true}));
 const source=path.join(home,'source');fs.mkdirSync(source);fs.mkdirSync(path.join(home,'.noteption'));
 const registry=path.join(home,'.noteption/projects.json');const project={id:'s',name:'S',projectPath:source,wikiRoot:path.join(home,'unopened-wiki'),storageRoot:path.join(home,'unopened-storage')};fs.writeFileSync(registry,JSON.stringify([project]));
 const text='// 😀\r\nexport function forward(input) {\r\n return "PRIVATE_BODY_MARKER";\r\n}\r\nfunction check(input) { return input.length < 9; }\r\n';const file=path.join(source,'gateway.ts');fs.writeFileSync(file,text);
 return {home,source,file,text,registry,project,args:{home,projectPath:source,file:'gateway.ts'}};
}
test('known file inspection returns unread bounded top-level locations without body or wiki reads',t=>{
 const f=fixture(t);assert.equal(typeof api.inspectSource,'function');const r=api.inspectSource(f.args);
 assert.equal(r.engine,'source-symbol-locations-v1');assert.equal(r.root,f.source);assert.equal(r.file,'gateway.ts');assert.equal(r.coverage,'unverified');assert.equal(r.ranked,false);assert.equal(r.evidence,false);assert.equal(r.binding,'syntax-declarations');assert.equal(r.hash,createHash('sha256').update(f.text).digest('hex'));
 assert.ok(r.symbols.some(x=>x.name==='forward'&&x.start===2&&x.end===4&&x.public));assert.ok(r.symbols.some(x=>x.name==='check'&&!x.public));assert.ok(!JSON.stringify(r).includes('PRIVATE_BODY_MARKER'));assert.ok(Buffer.byteLength(JSON.stringify(r))<=3000);
});
test('inspection keeps count and shared envelope byte caps and reports unsupported syntax as unverified',t=>{
 const f=fixture(t);fs.writeFileSync(f.file,Array.from({length:90},(_,i)=>`export function action${i}() { return ${i}; }`).join('\n'));
 for(const budget of[1500,3000,6000]){const r=api.inspectSource({...f.args,budget});assert.ok(r.symbols.length<=64);assert.ok(r.symbols.length);assert.equal(r.truncated,true);assert.ok(Buffer.byteLength(JSON.stringify(r))<=budget);}
 fs.writeFileSync(path.join(f.source,'legacy.py'),'def operate():\n return "PRIVATE_BODY_MARKER"\n');const r=api.inspectSource({...f.args,file:'legacy.py'});assert.deepEqual(r.symbols,[]);assert.equal(r.coverage,'unverified');
});
test('inspection rejects options, unsafe files, symlink targets and missing registration without setup',t=>{
 const f=fixture(t);for(const extra of[{query:'x'},{format:'numbered'},{callees:true},{projectMap:true},{budget:1499}])assert.throws(()=>api.inspectSource({...f.args,...extra}));
 for(const file of['../gateway.ts',f.file,'.env','private-key.ts'])assert.throws(()=>api.inspectSource({...f.args,file}));
 fs.symlinkSync(f.file,path.join(f.source,'alias.ts'));assert.throws(()=>api.inspectSource({...f.args,file:'alias.ts'}));
 fs.writeFileSync(f.registry,'[]');assert.throws(()=>api.inspectSource(f.args),/registered/i);assert.ok(!fs.existsSync(path.join(f.source,'.noteption')));
});
test('inspection rejects source changes after the initial file read',t=>{
 const f=fixture(t),read=fs.readFileSync;let calls=0;
 fs.readFileSync=function(file,...args){const bytes=read.call(this,file,...args);if(String(file)===f.file&&++calls===1)fs.writeFileSync(f.file,f.text+'\n// changed');return bytes;};
 try{assert.throws(()=>api.inspectSource(f.args),/changed/i);}finally{fs.readFileSync=read;}
});
test('inspection rechecks project registration after source validation',t=>{
 const f=fixture(t),read=fs.readFileSync;let calls=0;
 fs.readFileSync=function(file,...args){const bytes=read.call(this,file,...args);if(String(file)===f.file&&++calls===2)fs.writeFileSync(f.registry,JSON.stringify([{...f.project,storageRoot:path.join(f.home,'changed-storage')}]));return bytes;};
 try{assert.throws(()=>api.inspectSource(f.args),/registration changed/i);}finally{fs.readFileSync=read;}
});
