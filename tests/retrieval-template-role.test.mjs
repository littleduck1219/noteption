import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {retrieveMemory} from '../lib/retrieval.mjs';
function fixture(t){
 const home=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'noteption-template-role-')));t.after(()=>fs.rmSync(home,{recursive:true,force:true}));const source=path.join(home,'source'),storage=path.join(home,'knowledge'),wiki=path.join(storage,'Projects/Client');
 for(const dir of[source,wiki,path.join(home,'.noteption')])fs.mkdirSync(dir,{recursive:true});
 fs.writeFileSync(path.join(home,'.noteption/projects.json'),JSON.stringify([{id:'client',name:'Client',projectPath:source,storageRoot:storage,wikiRoot:wiki}]));fs.writeFileSync(path.join(home,'.noteption/config.json'),JSON.stringify({storage:{version:1,kind:'directory',root:storage,projectsRoot:'Projects',cheatsheetsRoot:'Cheatsheets',atlas:{enabled:false}}}));
 const text='export function renderManual(name:string) { return `\n'+('Generated introductory background without the requested terms.\n').repeat(24)+('gamma upload limit guidance for ${name}; operator instructions are reference material.\n').repeat(45)+('Generated trailing background without the requested terms.\n').repeat(24)+'`; }\n';
 fs.writeFileSync(path.join(source,'service.ts'),text);fs.writeFileSync(path.join(source,'engine.ts'),'export function enforceUploadLimit(bytes:number) {\n // gamma upload limit is checked before accepting the data.\n return bytes <= 1024;\n}\n');return{home,source,text};
}
test('routed template fragments remain searchable and do not fill the reserved implementation role',t=>{
 const f=fixture(t);const result=retrieveMemory({home:f.home,projectPath:f.source,query:'gamma upload limit',mode:'code',format:'numbered',budget:4200,limit:2,callees:false});
 assert.ok(Buffer.byteLength(JSON.stringify(result))<=4200);assert.equal(result.answerVerified,false);
 assert.ok(result.results.some(x=>x.role==='reference'&&x.numberedText.includes('operator instructions')));
 assert.ok(result.results.some(x=>x.role==='implementation'&&x.numberedText.includes('return bytes <= 1024')));
 for(const x of result.results)assert.equal(x.kind,'code');
});
test('explicit generator lookup keeps callable implementation and template source originals',t=>{
 const f=fixture(t);const result=retrieveMemory({home:f.home,projectPath:f.source,file:'service.ts',symbol:'renderManual',query:'renderManual',mode:'code',format:'numbered',budget:4200,limit:1,callees:false});
 const x=result.results[0];assert.ok(x);assert.equal(x.role,'implementation');assert.ok(x.numberedText.includes('function renderManual'));assert.equal(x.context.symbol,'renderManual');assert.equal(x.context.complete,false);assert.ok(x.hash);assert.equal(x.path,path.join(f.source,'service.ts'));
});
