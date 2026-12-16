import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as source from '../lib/source-retrieval.mjs';
function fixture(t){const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'noteption-path-map-')));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));return root;}
function write(root,relative,body='x'){const p=path.join(root,relative);fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,body);return p;}
const paths=result=>result.sourceProjectMap.directories.flatMap(d=>d.files.map(f=>d.path==='.'?f:d.path+'/'+f));
test('metadata map exports deep unread paths without source body reads or AST',t=>{
 const root=fixture(t);write(root,'a/b/c/d/project.rs',Buffer.from([0xff,0xfe]));write(root,'main.ts');
 assert.equal(typeof source.sourcePathMap,'function');const read=fs.readFileSync;fs.readFileSync=()=>{throw new Error('body read forbidden');};
 try{const result=source.sourcePathMap(root);assert.equal(result.root,root);assert.deepEqual(paths(result),['main.ts','a/b/c/d/project.rs']);assert.equal(result.sourceProjectMap.evidence,false);assert.equal(result.sourceProjectMap.indexedFiles,2);assert.equal(result.sourceProjectMap.truncated,false);}finally{fs.readFileSync=read;}
});
test('private hidden excluded oversized and symlink paths never enter map',t=>{
 const root=fixture(t),outside=fixture(t);write(root,'safe.ts');for(const name of ['.hidden/a.ts','secrets/a.ts','credentials.ts','node_modules/a.ts','build/a.ts','a.exe'])write(root,name);
 write(root,'large.ts',Buffer.alloc(1048577));write(outside,'outside.ts');fs.symlinkSync(outside,path.join(root,'link'));fs.symlinkSync(path.join(root,'safe.ts'),path.join(root,'alias.ts'));
 const result=source.sourcePathMap(root);assert.deepEqual(paths(result),['safe.ts']);assert.equal(result.sourceProjectMap.truncated,true);
});
test('bounded traversal honors byte/file caps and depth32, including 47-deep project',t=>{
 const root=fixture(t);for(let i=0;i<80;i++)write(root,String(i).padStart(2,'0')+'.ts');write(root,Array(47).fill('d').join('/')+'/deep.rs');
 const result=source.sourcePathMap(root);assert.ok(result.sourceProjectMap.listedFiles<=64);assert.equal(result.sourceProjectMap.truncated,true);assert.ok(Buffer.byteLength(JSON.stringify(result.sourceProjectMap))<=1536);assert.ok(!paths(result).some(x=>x.endsWith('deep.rs')));
 for(const maxBytes of [384,512,1536]){const r=source.sourcePathMap(root,{maxBytes});assert.ok(Buffer.byteLength(JSON.stringify(r.sourceProjectMap))<=maxBytes);}
 for(const maxBytes of [383,1537,NaN,512.5])assert.throws(()=>source.sourcePathMap(root,{maxBytes}));
});
test('all directory entries count toward5000 and opendir buffer stays32',t=>{
 const root=fixture(t);write(root,'safe.ts');const open=fs.opendirSync;let reads=0;const options=[];
 fs.opendirSync=function(p,opts){options.push(opts);return {readSync(){reads++;return {name:'.hidden'+reads,isSymbolicLink:()=>false,isDirectory:()=>false,isFile:()=>true};},closeSync(){}};};
 try{assert.equal(source.sourcePathMap(root),null);assert.ok(reads<=5000);assert.deepEqual(options,[{bufferSize:32}]);}finally{fs.opendirSync=open;}
});
test('queued directory replaced by symlink aborts without outside paths',t=>{
 const root=fixture(t),outside=fixture(t);write(root,'child/safe.ts');write(outside,'PRIVATE.ts');const open=fs.opendirSync;let replaced=false;
 fs.opendirSync=function(p,opts){if(p===path.join(root,'child')&&!replaced){replaced=true;fs.renameSync(p,p+'-old');fs.symlinkSync(outside,p);}return open.call(this,p,opts);};
 try{assert.equal(source.sourcePathMap(root),null);}finally{fs.opendirSync=open;}
});
test('already scanned directory mutation is caught by final metadata recheck',t=>{
 const root=fixture(t);write(root,'first/a.ts');write(root,'second/b.ts');const open=fs.opendirSync;let changed=false;
 fs.opendirSync=function(p,opts){if(p===path.join(root,'second')&&!changed){changed=true;write(root,'first/new.ts');const changedDirectory=path.join(root,'first');const previous=fs.statSync(changedDirectory);fs.utimesSync(changedDirectory,previous.atime,new Date(previous.mtimeMs+2000));}return open.call(this,p,opts);};
 try{assert.equal(source.sourcePathMap(root),null);}finally{fs.opendirSync=open;}
});
test('persistent root replacement and filesystem failures fail conservatively',t=>{
 const root=fixture(t);write(root,'a.ts');const open=fs.opendirSync;let replaced=false;
 fs.opendirSync=function(p,opts){if(p===root&&!replaced){replaced=true;fs.renameSync(root,root+'-old');fs.mkdirSync(root);t.after(()=>fs.rmSync(root+'-old',{recursive:true,force:true}));}return open.call(this,p,opts);};
 try{assert.equal(source.sourcePathMap(root),null);}finally{fs.opendirSync=open;}
 fs.opendirSync=()=>{throw new Error('PRIVATE outside error');};try{assert.equal(source.sourcePathMap(root),null);}finally{fs.opendirSync=open;}
 assert.equal(source.sourcePathMap(path.join(root,'missing')),null);
});

test('directory round robin preserves deep unread documentation alongside many root code paths',t=>{
 const root=fixture(t);for(let i=0;i<200;i++)write(root,'code'+String(i).padStart(3,'0')+'.ts');write(root,'docs/deep/contracts/guide.md',Buffer.from([0xff]));
 const result=source.sourcePathMap(root,{maxBytes:1200});assert.ok(paths(result).includes('docs/deep/contracts/guide.md'));assert.equal(result.sourceProjectMap.indexedFiles,201);assert.equal(result.sourceProjectMap.truncated,true);assert.ok(Buffer.byteLength(JSON.stringify(result.sourceProjectMap))<=1200);
 assert.deepEqual(source.sourcePathMap(root,{maxBytes:1200}),result);
});
