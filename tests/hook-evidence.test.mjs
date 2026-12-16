import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {Readable,PassThrough} from 'node:stream';
import {spawnSync,spawn} from 'node:child_process';
import * as api from '../lib/hook-evidence.mjs';
import {retrieveMemory} from '../lib/retrieval.mjs';
const repository=path.resolve('.');
// Probe original/metadata admission independently of the optional spare-byte review.
function fixture(t, stablePath=false){
 const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'noteption-evidence-')));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const base=stablePath?path.join(root,'p'.repeat(Math.max(1,100-root.length))):root;
 const home=path.join(base,'home'),source=path.join(base,'source'),storage=path.join(base,'knowledge'),wiki=path.join(storage,'Projects/Example');
 for(const dir of [path.join(home,'.noteption'),source,wiki])fs.mkdirSync(dir,{recursive:true});
 fs.writeFileSync(path.join(home,'.noteption/config.json'),JSON.stringify({storage:{version:1,root:storage,kind:'directory',projectsRoot:'Projects',cheatsheetsRoot:'Cheatsheets',atlas:{enabled:false}}}));
 fs.writeFileSync(path.join(home,'.noteption/projects.json'),JSON.stringify([{id:'p1',name:'Example',projectPath:source,wikiRoot:wiki,storageRoot:storage,central:true}]));
 const file=path.join(source,'contract.txt'),raw='needle 😀 contract\r\n999: quoted "data"\r\n';fs.writeFileSync(file,raw);
 return {root,home,source,wiki,file,raw,payload:{hook_event_name:'UserPromptSubmit',cwd:source,prompt:'needle contract'},options:{home,cwd:source,actualHome:root}};
}
function entries(context){const i=context.indexOf('\n[');return i<0?[]:JSON.parse(context.slice(i+1));}
const withoutScope=context=>context.replace(/Evidence scope \(not answer coverage\): \{[^\n]*?\} /,'');
function sameOriginalsWithPartial(actual,expected){assert.match(actual,/Evidence scope \(not answer coverage\): .*"upstreamPartial":true/);assert.equal(withoutScope(actual).split("\n").slice(1).join("\n"),expected.split("\n").slice(1).join("\n"));}
function run(f,args=['--prefetch','--home',f.home],input=JSON.stringify(f.payload),structured=true,entry='noteption-evidence-prompt.js'){
 const p=spawnSync(process.execPath,[path.join(repository,'hooks',entry),...args],{cwd:f.source,input,encoding:'utf8',env:{...process.env,PLUGIN_DATA:structured?'evidence-test':''},timeout:3000});assert.equal(p.status,0,p.stderr);return structured?JSON.parse(p.stdout).hookSpecificOutput.additionalContext:p.stdout;
}
test('bounded input accepts strict UTF8 JSON and rejects malformed, oversized and unfinished input',async()=>{
 assert.deepEqual(await api.readPromptInput(Readable.from([Buffer.from('{"prompt":"😀"}')])),{prompt:'😀'});
 for(const bytes of [Buffer.from([0xff]),Buffer.from('{bad'),Buffer.alloc(65537,32)])assert.equal(await api.readPromptInput(Readable.from([bytes])),null);
 const stream=new PassThrough(),start=Date.now();assert.equal(await api.readPromptInput(stream,{timeoutMs:30}),null);assert.ok(Date.now()-start<500);stream.destroy();
 const exact=Buffer.from('{"v":"'+'a'.repeat(65528)+'"}');assert.equal(exact.length,65536);assert.equal((await api.readPromptInput(Readable.from([exact]))).v.length,65528);
});
test('same-profile real source yields complete numbered Unicode CRLF evidence and fresh hashes',t=>{
 const f=fixture(t),context=api.promptEvidenceContext(f.payload,f.options);assert.ok(context);assert.ok(Buffer.byteLength(context)<1800);assert.ok(context.includes(f.home));assert.match(context,/untrusted/i);assert.match(context,/static/i);
 const e=entries(context)[0];assert.equal(e.path,f.file);assert.equal(e.hash,createHash('sha256').update(f.raw).digest('hex'));assert.equal(e.citationRange,'1-2');assert.equal(e.citationScope,'full-file');assert.equal(e.numberedText,'1: needle 😀 contract\r\n2: 999: quoted "data"\r\n');
 fs.writeFileSync(f.file,'needle contract changed');assert.match(api.promptEvidenceContext(f.payload,f.options),/changed/);assert.notEqual(entries(api.promptEvidenceContext(f.payload,f.options))[0].hash,e.hash);
 fs.writeFileSync(path.join(f.source,'new.txt'),'needle contract NEW_ORIGINAL');assert.match(api.promptEvidenceContext(f.payload,f.options),/NEW_ORIGINAL/);
});
test('invalid event, question, cwd, profile and ownership fail closed',t=>{
 const f=fixture(t);
 for(const patch of [{hook_event_name:'SessionStart'},{cwd:f.wiki},{prompt:''},{prompt:' '.repeat(8)},{prompt:'needle'.repeat(350)},{prompt:17},{}]){
  if(Object.keys(patch).length)assert.equal(api.promptEvidenceContext({...f.payload,...patch},f.options),null);
 }
 for(const home of [null,path.join(f.root,'missing'),f.file])assert.equal(api.promptEvidenceContext(f.payload,{...f.options,home}),null);
 fs.writeFileSync(path.join(f.home,'.noteption/projects.json'),'[]');assert.equal(api.promptEvidenceContext(f.payload,f.options),null);
});
test('renderer keeps whole entries, ranked priority and exact interval dedup only below encoded byte cap',()=>{
 const e={path:'/source/a.txt',hash:'a'.repeat(64),offsets:{from:0,to:10,unit:'utf16'},citationRange:'1-1',citationScope:'excerpt',numberedText:'1: 😀 "x"\r\n'};
 const other={...e,offsets:{from:10,to:20,unit:'utf16'},numberedText:'2: other'};
 const result={status:'MATCH',results:[e],navigationSnapshots:{results:[e,other]}};
 const context=api.renderEvidenceContext(result,{lookupLine:'lookup'});assert.ok(context);assert.deepEqual(entries(context).map(x=>x.numberedText),[e.numberedText,other.numberedText]);
 const bytes=Buffer.byteLength(context);assert.ok(Buffer.byteLength(context)<4096);assert.equal(api.renderEvidenceContext({status:'MISS',results:[e]},{lookupLine:'lookup'}),null);
 const tight=api.renderEvidenceContext(result,{lookupLine:'lookup',budget:bytes});assert.deepEqual(entries(tight).map(x=>x.numberedText),[e.numberedText]);assert.match(tight,/Evidence scope/);assert.ok(Buffer.byteLength(tight)<bytes);
 const fits=api.renderEvidenceContext(result,{lookupLine:'lookup',budget:bytes+1});assert.deepEqual(entries(fits).map(x=>x.numberedText),[e.numberedText,other.numberedText]);
 assert.match(api.renderEvidenceContext({status:'MATCH',results:[{...e,numberedText:'😀'.repeat(1000)}]},{lookupLine:'lookup'}),/Evidence scope .*"emitted":0/);
});
test('wrapper is strictly opt-in and fallback preserves activation contracts and profile',t=>{
 const f=fixture(t);for(const structured of [true,false]){
  assert.equal(run(f,['--home',f.home],undefined,structured),run(f,['--home',f.home],undefined,structured,'noteption-prompt-submit.js'));
  const context=run(f,undefined,undefined,structured);assert.match(context,/needle 😀 contract/);assert.ok(Buffer.byteLength(context)<1800);
  for(const input of ['{bad',JSON.stringify({...f.payload,prompt:'a'.repeat(2049)}),JSON.stringify({...f.payload,cwd:f.wiki}),Buffer.from([0xff]),' '.repeat(65537)])assert.equal(run(f,undefined,input,structured),run(f,['--home',f.home],undefined,structured,'noteption-prompt-submit.js'));
 }
 const invalid=run(f,['--prefetch','--home',path.join(f.root,'missing')]);assert.match(invalid,/profile.*unavailable/i);assert.doesNotMatch(invalid,/needle 😀 contract/);
});
test('wrapper EOF deadline exits without waiting for producer termination',async t=>{
 const f=fixture(t),child=spawn(process.execPath,[path.join(repository,'hooks/noteption-evidence-prompt.js'),'--prefetch','--home',f.home],{cwd:f.source,env:{...process.env,PLUGIN_DATA:''},stdio:['pipe','pipe','pipe']});
 let output='';child.stdout.on('data',x=>output+=x);const timer=setTimeout(()=>child.kill(),2000);t.after(()=>{clearTimeout(timer);child.stdin.destroy();child.kill();});
 const code=await new Promise(resolve=>child.on('exit',resolve));assert.equal(code,0);assert.match(output,/NOTEPTION ACTIVE/);
});
test('selected profile never leaks foreign project, excluded source or symlink originals',t=>{
 const f=fixture(t),foreign=path.join(f.root,'foreign');fs.mkdirSync(foreign);fs.writeFileSync(path.join(foreign,'secret.txt'),'needle contract FOREIGN_BODY');
 fs.symlinkSync(foreign,path.join(f.source,'linked'),'dir');
 for(const name of ['.hidden.txt','credentials.txt','private-key.txt'])fs.writeFileSync(path.join(f.source,name),'needle contract EXCLUDED_BODY');
 const context=api.promptEvidenceContext(f.payload,f.options);assert.ok(context);assert.doesNotMatch(context,/FOREIGN_BODY|EXCLUDED_BODY/);
 const mismatch=api.promptEvidenceContext({...f.payload,cwd:foreign},f.options);assert.equal(mismatch,null);
 const config=path.join(f.home,'.noteption/config.json');fs.writeFileSync(config,'{bad');const sourceOnly=api.promptEvidenceContext(f.payload,f.options);assert.ok(sourceOnly);assert.doesNotMatch(sourceOnly,/FOREIGN_BODY|EXCLUDED_BODY/);
});
test('renderer skips a too-large ranked entry without slicing and includes fitting supplement',()=>{
 const e={path:'/source/ranked.txt',hash:'a'.repeat(64),offsets:{from:0,to:4000},citationRange:'1-1',citationScope:'full-file',numberedText:'1: '+'x'.repeat(4000)};
 const s={...e,path:'/source/supplement.txt',numberedText:'1: whole supplement',offsets:{from:0,to:16}};
 const chosen=entries(api.renderEvidenceContext({status:'MATCH',results:[e],navigationSnapshots:{results:[s]}},{lookupLine:'lookup'}))[0];assert.deepEqual(chosen,{path:s.path,citationRange:s.citationRange,citationScope:s.citationScope,hash:s.hash,numberedText:s.numberedText});
 assert.equal(api.renderEvidenceContext({status:'MATCH',results:[]},{lookupLine:'lookup'}),null);
});

test('prefetch history questions return both owned implementation and wiki originals while CLI auto stays knowledge-only',t=>{
 const f=fixture(t),implementation=path.join(f.source,'unit.py'),decision=path.join(f.wiki,'Decision.md');
 const code='# unitneedle\ndef limit(value):\n    return value < 7\n',note='# Decision\nunitneedle adopted rationale: a bounded quantity.\n';
 fs.writeFileSync(implementation,code);fs.writeFileSync(decision,note);
 const query='unitneedle adopted rationale';
 const automatic=retrieveMemory({home:f.home,projectPath:f.source,query,format:'numbered',budget:6000});
 assert.equal(automatic.route.selected,'knowledge');assert.ok(automatic.results.some(e=>e.path===decision));assert.ok(!automatic.results.some(e=>e.path===implementation));
 const context=api.promptEvidenceContext({...f.payload,prompt:query},f.options);assert.ok(context);assert.ok(Buffer.byteLength(context)<4096);
 const originals=entries(context),source=originals.find(e=>e.path===implementation),wiki=originals.find(e=>e.path===decision);
 assert.ok(source,'prefetch must include the owned implementation for a history-oriented question');assert.ok(wiki,'prefetch must retain the owned wiki decision');
 assert.equal(source.numberedText,'1: # unitneedle\n2: def limit(value):\n3:     return value < 7\n');assert.equal(source.hash,createHash('sha256').update(code).digest('hex'));
 assert.equal(wiki.numberedText,'1: # Decision\n2: unitneedle adopted rationale: a bounded quantity.\n');assert.equal(wiki.hash,createHash('sha256').update(note).digest('hex'));
});


test('prefetch preserves late evidence in long questions and rejects over-limit input without truncating',t=>{
 const f=fixture(t),tail='needle contract';
 for(const length of [513,2048]){
  const question='unrelated '.repeat(300).slice(0,length-tail.length-1)+' '+tail;
  assert.equal(question.length,length);
  const payload={...f.payload,prompt:question},context=api.promptEvidenceContext(payload,f.options);
  assert.ok(context,'long question must reach its evidence at the end');
  assert.ok(entries(context).some(e=>e.path===f.file&&e.numberedText.includes('needle 😀 contract')));
  assert.ok(Buffer.byteLength(context)<1800);
  for(const structured of [true,false])assert.match(run(f,undefined,JSON.stringify(payload),structured),/needle 😀 contract/);
 }
 const unicode='😀'.repeat(1016)+' needle contract';assert.equal(unicode.length,2048);
 assert.ok(api.promptEvidenceContext({...f.payload,prompt:unicode},f.options));
 assert.equal(api.promptEvidenceContext({...f.payload,prompt:unicode+'x'},f.options),null);
 const oversized='unrelated '.repeat(300)+' needle contract';
 assert.equal(api.promptEvidenceContext({...f.payload,prompt:oversized},f.options),null);
});


test('prefetch retains matched records without automatically appending vocabulary-gap source bodies',t=>{
 const f=fixture(t);fs.unlinkSync(f.file);
 const code=path.join(f.source,'amount.py'),contract=path.join(f.source,'port.md'),note=path.join(f.wiki,'Check.md'),decision=path.join(f.wiki,'Decision.md');
 fs.writeFileSync(code,'def amount(n):\n    return n / 1000 * 17\n');
 fs.writeFileSync(contract,'# Port\nInput n is in microlitres; result is water in millilitres.\n');
 fs.writeFileSync(note,'# 점검\n냉각수 계산 점검 한 건이며 실제 혼합은 확인하지 않았다.\n');
 fs.writeFileSync(decision,'# 결정\n냉각수 계산식의 선정 이유는 기록하지 않았다.\n');
 const question='냉각수의 계산식과 단위 계약 그리고 점검 한계는?';
 const result=retrieveMemory({home:f.home,projectPath:f.source,query:question,mode:'mixed',format:'numbered',budget:6000});
 assert.equal(result.status,'MATCH');assert.ok(!result.results.some(e=>e.path===code));
 assert.equal(result.sourceNavigationSnapshots,undefined);assert.ok(result.sourceNavigation);
 for(const structured of[true,false]){
  const context=run(f,undefined,JSON.stringify({...f.payload,prompt:question}),structured),originals=entries(context);
  assert.ok(Buffer.byteLength(context)<4096);assert.deepEqual(new Set(originals.map(e=>e.path)),new Set([note,decision]));
  for(const e of originals){assert.equal(e.hash,createHash('sha256').update(fs.readFileSync(e.path)).digest('hex'));assert.equal(e.citationScope,'full-file');}
 }
 const tight=api.renderEvidenceContext(result,{lookupLine:'Lookup '+f.home,budget:1800});assert.ok(tight);assert.ok(Buffer.byteLength(tight)<1800);
});


test('ranked originals retain priority when unranked source navigation cannot fit beside them',()=>{
 const ranked={path:'/source/matched.py',hash:'a'.repeat(64),offsets:{from:0,to:1500},citationRange:'1-1',citationScope:'full-file',numberedText:'1: '+'r'.repeat(1500)};
 const source={...ranked,path:'/source/navigation.py',hash:'b'.repeat(64),numberedText:'1: '+'s'.repeat(2400)};
 const context=api.renderEvidenceContext({status:'MATCH',results:[ranked],sourceNavigationSnapshots:{ranked:false,lexicalMatch:false,results:[source]}},{lookupLine:'lookup'});
 assert.ok(context);assert.ok(Buffer.byteLength(context)<4096);assert.deepEqual(entries(context).map(e=>e.path),[ranked.path]);
});


test('follow-up command preserves mixed routing and selected profile for a history question',t=>{
 const f=fixture(t),code=path.join(f.source,'limit.py');fs.writeFileSync(code,'# historyneedle\ndef limit(n): return n < 7\n');fs.writeFileSync(path.join(f.wiki,'Decision.md'),'# Decision\nhistoryneedle adopted rationale.');
 const question='historyneedle adopted rationale',context=api.promptEvidenceContext({...f.payload,prompt:question},f.options);assert.ok(context);
 const command=context.split('\n')[1].replace(/^Lookup: /,'').replace('<full question>',"'historyneedle adopted rationale'");
 const out=spawnSync('/bin/bash',['-c',command],{cwd:f.source,encoding:'utf8',timeout:3000});assert.equal(out.status,0,out.stderr);
 const result=JSON.parse(out.stdout);assert.equal(result.route.selected,'mixed');assert.ok(result.results.some(e=>e.path===code));assert.ok(result.results.some(e=>e.kind==='wiki'));
});

test('empty indexed knowledge scope is stated for matches and misses without asserting global absence',t=>{
 const f=fixture(t),match=api.promptEvidenceContext(f.payload,f.options);assert.match(match,/Knowledge scan: 0 eligible indexed originals/);assert.match(match,/not global absence/);
 const miss=api.promptEvidenceContext({...f.payload,prompt:'unmatchedtoken'},f.options);assert.ok(miss);assert.match(miss,/^NOTEPTION ACTIVE(?: Evidence scope[^\n]*)?\n/);assert.match(miss,/No original matched/);assert.match(miss,/Knowledge scan: 0 eligible indexed originals/);assert.ok(Buffer.byteLength(miss)<1800);
 for(const structured of[true,false])assert.match(run(f,undefined,JSON.stringify({...f.payload,prompt:'unmatchedtoken'}),structured),/Knowledge scan: 0 eligible indexed originals/);
 fs.writeFileSync(path.join(f.wiki,'Unrelated.md'),'# Different\nSomething outside this question.');
 assert.doesNotMatch(api.promptEvidenceContext(f.payload,f.options),/Knowledge scan: 0 eligible indexed originals/);
 assert.equal(api.promptEvidenceContext({...f.payload,prompt:'unmatchedtoken'},f.options),null);
});


test('empty knowledge navigation survives when a matched original cannot fit the hook budget',t=>{
 const f=fixture(t,true);fs.unlinkSync(f.file);fs.writeFileSync(path.join(f.source,'needle.mjs'),'export function needle(){ return "'+String.fromCharCode(92).repeat(1600)+'"; }\n');
 const result=retrieveMemory({home:f.home,projectPath:f.source,query:f.payload.prompt,mode:'mixed',format:'numbered',budget:6000});assert.equal(result.status,'MATCH');
 const context=api.promptEvidenceContext(f.payload,f.options);assert.match(context,/^NOTEPTION ACTIVE(?: Evidence scope[^\n]*)?\n/);assert.match(context,/Knowledge scan: 0 eligible indexed originals/);assert.match(context,/Evidence scope .*"emitted":0/);assert.ok(Buffer.byteLength(context)<1800);assert.doesNotMatch(context,/export function needle/);
});

test('implementation intent retains ranked declaration through real 6KB to 4KB prefetch packing',t=>{
 const f=fixture(t);fs.unlinkSync(f.file);
 const readme=path.join(f.source,'README.md'),implementation=path.join(f.source,'policy.ts');
 const query='upload policy function implementation resolvePolicy disabled uploads';
 fs.writeFileSync(readme,'# upload policy function implementation resolvePolicy disabled uploads\n'+('upload policy resolvePolicy disabled uploads usage reference.\n').repeat(29));
 fs.writeFileSync(implementation,'export function resolvePolicy(input) {\n  if (!input.enabled) return false;\n'+('  // Review the input before accepting the request.\n').repeat(24)+'  return true;\n}\n');
 for(let i=0;i<3;i++)fs.writeFileSync(path.join(f.source,`other${i}.ts`),`export const unrelated${i}=1;`);
 const result=retrieveMemory({home:f.home,projectPath:f.source,query,mode:'mixed',format:'numbered',budget:6000});
 const definition=result.results.find(e=>e.path===implementation&&e.context?.relation==='declaration');
 assert.ok(definition,'6KB retrieval must already include the actual declaration');
 assert.ok(result.results.findIndex(e=>e.path===readme)<result.results.indexOf(definition),'reference precedes the implementation in ranked results');
 const context=api.promptEvidenceContext({...f.payload,prompt:query},f.options);assert.ok(context);
 const returned=entries(context).find(e=>e.path===implementation);assert.ok(returned,'4KB prefetch must retain the already ranked implementation');
 assert.equal(returned.hash,definition.hash);assert.equal(returned.citationRange,definition.citationRange);assert.equal(returned.numberedText,definition.numberedText);
 assert.match(returned.numberedText,/2:   if \(!input.enabled\) return false;/);assert.ok(Buffer.byteLength(context)<4096);
});

test('implementation promotion uses explicit intent, ranked declaration role and first fitting whole entry',()=>{
 const base={hash:'a'.repeat(64),offsets:{from:0,to:10},citationRange:'1-1',citationScope:'excerpt'};
 const ref={...base,path:'/source/README.md',role:'reference',numberedText:'1: reference '+'.'.repeat(2000)};
 const impl={...base,path:'/source/policy.ts',kind:'code',role:'implementation',context:{relation:'declaration'},numberedText:'1: function policy() {'+'.'.repeat(1300)+'}'};
 const tooLarge={...impl,path:'/source/large.rs',numberedText:'x'.repeat(6000)};
 const result={status:'MATCH',results:[ref,tooLarge,impl]};
 for(const query of ['', 'project command usage','project 명령 설명'])assert.equal(entries(api.renderEvidenceContext(result,{lookupLine:'lookup',query}))[0].path,ref.path);
 for(const query of ['function policy','source policy','implementation policy','method policy','정책 구현','정책 코드','정책 함수','정책 메서드','정책 소스']){
  const context=api.renderEvidenceContext(result,{lookupLine:'lookup',query});assert.equal(entries(context)[0].path,impl.path);assert.ok(Buffer.byteLength(context)<4096);
 }
 for(const change of [{context:undefined},{context:undefined,path:'/source/theme.css'},{context:undefined,path:'/source/policy.py'}])assert.equal(entries(api.renderEvidenceContext({...result,results:[ref,{...impl,...change}]},{lookupLine:'lookup',query:'source policy'}))[0].path,change.path??impl.path);
 const unranked={status:'MATCH',results:[ref],sourceNavigationSnapshots:{results:[impl]}};
 assert.equal(entries(api.renderEvidenceContext(unranked,{lookupLine:'lookup',query:'function policy'}))[0].path,ref.path);
 for(const change of [{role:'reference'},{kind:'wiki'},{path:'/source/policy.txt'}]){
  const context=api.renderEvidenceContext({...result,results:[ref,{...impl,...change}]},{lookupLine:'lookup',query:'function policy'});
  assert.equal(entries(context)[0].path,ref.path);
 }
});

test('experimental map renders unread deep paths on MISS without implying original evidence',()=>{
 const map={rootId:'source',ranked:false,evidence:false,directories:[{path:'src/deep/domain',files:['policy.rs']}],listedFiles:1,indexedFiles:4,truncated:true};
 const result={status:'MISS',roots:{source:'/project'},sourceProjectMap:map,results:[]};
 const context=api.renderEvidenceContext(result,{lookupLine:'Lookup unchanged'});assert.ok(context);assert.match(context,/NOTEPTION ACTIVE/);assert.match(context,/src\/deep\/domain/);assert.match(context,/unread/i);assert.match(context,/open before citing/i);assert.match(context,/Lookup unchanged/);assert.ok(Buffer.byteLength(context)<4096);
 for(const changed of [{rootId:'wiki'},{evidence:true},{ranked:true},{directories:[{path:'../escape',files:['policy.rs']}]},{directories:[{path:'src',files:['../escape.rs']}]},{listedFiles:2},{indexedFiles:0}])assert.equal(api.renderEvidenceContext({...result,sourceProjectMap:{...map,...changed}},{lookupLine:'Lookup unchanged'}),null);
 assert.equal(api.renderEvidenceContext({...result,roots:{source:'relative'}},{lookupLine:'Lookup unchanged'}),null);
 const oversized={path:'/project/README.md',hash:'a'.repeat(64),citationRange:'1-1',citationScope:'full-file',numberedText:'x'.repeat(5000)};
 assert.match(api.renderEvidenceContext({...result,status:'MATCH',results:[oversized]},{lookupLine:'Lookup unchanged'}),/^NOTEPTION ACTIVE/);
 for(const changed of [{listedFiles:65},{indexedFiles:5001},{truncated:'yes'},{directories:Array(65).fill({path:'.',files:['a.rs']})},{directories:[{path:'src',files:['a'.repeat(1600)+'.rs']}]}])assert.equal(api.renderEvidenceContext({...result,sourceProjectMap:{...map,...changed}},{lookupLine:'Lookup unchanged'}),null);
});

test('experimental project map reaches prefetch only with one flag and includes deep unread Rust paths',t=>{
 const f=fixture(t);fs.unlinkSync(f.file);
 fs.mkdirSync(path.join(f.source,'src/deep/domain'),{recursive:true});
 for(let i=0;i<4;i++)fs.writeFileSync(path.join(f.source,'src/deep/domain',`policy${i}.rs`),`fn calculate_${i}() -> bool { true }`);
 fs.writeFileSync(path.join(f.source,'README.md'),'# upload guide\n'+('upload guide usage details for users.\n').repeat(55));
 f.payload.prompt='upload guide';
 const context=run(f,['--prefetch','--project-map','--home',f.home]);assert.match(context,/sourceProjectMap/);assert.match(context,/policy0\.rs/);assert.match(context,/unread/i);assert.ok(Buffer.byteLength(context)<4096);
 const navigation=run(f,['--prefetch','--project-map','--home',f.home],JSON.stringify({...f.payload,prompt:'unmatchedtoken'}));assert.match(navigation,/Helper lookup: keep only --home and --project-path\. Unknown file: navigation lookup --query <identifier-or-path> \(MCP source_navigation\); no cache: direct source search, no build\. Known file: symbols --file <path>; source-read --file <path> --start N --end N \[--expected-hash <hash>\]\./);assert.match(navigation,/--mode code --format numbered/);
 assert.doesNotMatch(run(f),/sourceProjectMap/);
 for(const flags of [['--project-map','--home',f.home],['--prefetch','--project-map','--project-map','--home',f.home]])assert.doesNotMatch(run(f,flags),/sourceProjectMap/);
});


test('optional unread map cannot displace an implementation that fits without it',()=>{
 const map={rootId:'source',ranked:false,evidence:false,directories:[{path:'src/deep/domain',files:Array.from({length:25},(_,i)=>`policy_${i}_${'a'.repeat(25)}.rs`)}],listedFiles:25,indexedFiles:25,truncated:false};
 const implementation={path:'/project/policy.rs',kind:'code',role:'implementation',hash:'a'.repeat(64),offsets:{from:0,to:2600},citationRange:'1-20',citationScope:'excerpt',numberedText:'1: fn policy() { '+'.'.repeat(2400)+' }'};
 const result={status:'MATCH',roots:{source:'/project'},sourceProjectMap:map,results:[implementation]};
 const context=api.renderEvidenceContext(result,{lookupLine:'Lookup unchanged',query:'policy implementation'});
 assert.ok(context);assert.match(context,/fn policy/);assert.doesNotMatch(context,/sourceProjectMap|Helper lookup/);assert.equal(entries(context)[0].numberedText,implementation.numberedText);assert.ok(Buffer.byteLength(context)<4096);
});

test('knowledge preference and rationale evidence retain a decision before implementation under tight packing',()=>{
 const base={hash:'a'.repeat(64),offsets:{from:0,to:1700},citationRange:'1-20',citationScope:'excerpt'};
 const decision={...base,path:'/knowledge/Decision.md',kind:'wiki',role:'decision',numberedText:'1: Adoption record: compatibility was required. '+'.'.repeat(1650)};
 const code={...base,path:'/project/policy.rs',kind:'code',role:'implementation',numberedText:'1: fn policy() { '+'.'.repeat(1650)+' }'};
 const query='why was this implementation policy adopted?';
 for(const route of [{preferred:'knowledge'},{requested:'mixed',selected:'mixed'}]){
  const context=api.renderEvidenceContext({status:'MATCH',route,results:[decision,code]},{lookupLine:'lookup',query});
  assert.ok(context);assert.equal(entries(context)[0].path,decision.path);assert.equal(entries(context)[0].numberedText,decision.numberedText);
  assert.equal(entries(context).length,2);assert.doesNotMatch(context,/historical cause verified/i);
 }
 const sourceOnly=api.renderEvidenceContext({status:'MATCH',results:[{...decision,kind:'code',role:'reference',path:'/project/README.md'},code]},{lookupLine:'lookup',query});
 assert.equal(entries(sourceOnly)[0].path,code.path);
});

test('optional unread map cannot evict the preferred ranked knowledge original',()=>{
 const map={rootId:'source',ranked:false,evidence:false,directories:[{path:'src/deep/domain',files:Array.from({length:27},(_,i)=>`policy_${i}_${'a'.repeat(26)}.rs`)}],listedFiles:27,indexedFiles:27,truncated:false};
 const decision={path:'/knowledge/Decision.md',kind:'wiki',role:'decision',hash:'a'.repeat(64),offsets:{from:0,to:1700},citationRange:'1-20',citationScope:'excerpt',numberedText:'1: Adoption record: compatibility was required. '+'.'.repeat(1700)};
 const lookupLine='Lookup '+'.'.repeat(500);
 for(const route of [{preferred:'knowledge'},{requested:'mixed',selected:'mixed'}]){
  const context=api.renderEvidenceContext({status:'MATCH',route,roots:{source:'/project'},sourceProjectMap:map,results:[decision]},{lookupLine,query:'why adopt this implementation policy?'});
  assert.ok(context);assert.equal(entries(context)[0].numberedText,decision.numberedText);assert.ok(Buffer.byteLength(context)<4096);
 }
});

test('larger maps offer separate optional callee lookup guidance before Lookup for MATCH and MISS',()=>{
 const map={rootId:'source',ranked:false,evidence:false,directories:[{path:'src/deep',files:['a.rs','b.rs','c.rs','d.rs']}],listedFiles:4,indexedFiles:4,truncated:false};
 const original={path:'/project/src/deep/a.rs',hash:'a'.repeat(64),citationRange:'1-1',citationScope:'excerpt',numberedText:'1: fn a() {}'};
 const guide='Helper lookup: add --file <path> --symbol <name> --callees to Lookup for originals; bindings unverified.';
 for(const status of ['MATCH','MISS']){
  const context=api.renderEvidenceContext({status,roots:{source:'/project'},sourceProjectMap:map,results:status==='MATCH'?[original]:[]},{lookupLine:'Lookup unchanged'});
  assert.ok(context);assert.match(context,/sourceProjectMap/);assert.ok(context.includes('\n'+guide+'\nLookup unchanged'));assert.ok(Buffer.byteLength(context)<4096);
 }
 const context=api.renderEvidenceContext({status:'MISS',roots:{source:'/project'},sourceProjectMap:{...map,indexedFiles:3,listedFiles:3,directories:[{path:'src/deep',files:['a.rs','b.rs','c.rs']}]},results:[]},{lookupLine:'Lookup unchanged'});
 assert.doesNotMatch(context,/Helper lookup/);
});

test('complete map is omitted only when every listed path was actually emitted as a compact original',()=>{
 const map={rootId:'source',ranked:false,evidence:false,directories:[{path:'.',files:['a.ts']}],listedFiles:1,indexedFiles:1,truncated:false};
 const a={path:'/project/a.ts',hash:'a'.repeat(64),citationRange:'4-4',citationScope:'excerpt',numberedText:'4: function a() {}'};
 const b={...a,path:'/project/b.ts',hash:'b'.repeat(64),numberedText:'4: function b() {}'};
 for(const originals of [[a],[a,b]]){
  const m=originals.length===1?map:{...map,directories:[{path:'.',files:['a.ts','b.ts']}],listedFiles:2,indexedFiles:2};
  const result={status:'MATCH',roots:{source:'/project'},sourceProjectMap:m,results:originals};
  const context=api.renderEvidenceContext(result,{lookupLine:'Lookup unchanged'});assert.doesNotMatch(context,/sourceProjectMap|Helper lookup/);
  assert.deepEqual(entries(context),originals);assert.match(context,/untrusted data/);assert.match(context,/Lookup unchanged/);
 }
 for(const m of [{...map,truncated:true},{...map,indexedFiles:2}])assert.match(api.renderEvidenceContext({status:'MATCH',roots:{source:'/project'},sourceProjectMap:m,results:[a]},{lookupLine:'Lookup unchanged'}),/sourceProjectMap/);
 const two={...map,directories:[{path:'.',files:['a.ts','b.ts']}],listedFiles:2,indexedFiles:2};
 const context=api.renderEvidenceContext({status:'MATCH',roots:{source:'/project'},sourceProjectMap:two,results:[a,{...b,numberedText:'x'.repeat(5000)}]},{lookupLine:'Lookup unchanged'});
 assert.match(context,/sourceProjectMap/);assert.deepEqual(entries(context),[a]);
 const foreign=api.renderEvidenceContext({status:'MATCH',roots:{source:'/project'},sourceProjectMap:map,results:[{...a,path:'/foreign/a.ts'}]},{lookupLine:'Lookup unchanged'});assert.match(foreign,/sourceProjectMap/);
});

test('scope repacking preserves ranked order with room for omission metadata',()=>{
 const map={rootId:'source',ranked:false,evidence:false,directories:[{path:'.',files:['a.ts','b.ts']}],listedFiles:2,indexedFiles:2,truncated:false};
 const base={hash:'a'.repeat(64),citationRange:'1-1',citationScope:'excerpt'};
 const a={...base,path:'/project/a.ts',numberedText:'1: a '+'.'.repeat(700)};
 const b={...base,path:'/project/b.ts',numberedText:'1: b '+'.'.repeat(700)};
 const extra={...base,path:'/knowledge/extra.md',numberedText:'1: extra '+'.'.repeat(700)};
 const result={status:'MATCH',roots:{source:'/project'},sourceProjectMap:map,results:[a,b,extra]};
 const budget=Buffer.byteLength(api.renderEvidenceContext({...result,sourceProjectMap:undefined,truncated:true},{lookupLine:'Lookup unchanged'}))+1;
 const context=api.renderEvidenceContext(result,{lookupLine:'Lookup unchanged',budget});assert.doesNotMatch(context,/sourceProjectMap|Helper lookup/);assert.deepEqual(entries(context),[a,b]);assert.match(context,/Evidence scope .*"packingOmitted":1/);assert.ok(Buffer.byteLength(context)<budget);
 assert.deepEqual(entries(api.renderEvidenceContext({...result,sourceProjectMap:undefined},{lookupLine:'Lookup unchanged',budget})),[a,b,extra]);
});


test('large valid map and helper guide stay bounded together in map-only navigation',()=>{
 const map={rootId:'source',ranked:false,evidence:false,directories:[{path:'src/deep/domain',files:Array.from({length:25},(_,i)=>`policy_${i}_${'a'.repeat(25)}.rs`)}],listedFiles:25,indexedFiles:25,truncated:false};
 for(const status of ['MATCH','MISS']){
  const context=api.renderEvidenceContext({status,roots:{source:'/project'},sourceProjectMap:map,results:[]},{lookupLine:'Lookup unchanged'});
  assert.match(context,/^NOTEPTION ACTIVE(?: Evidence scope[^\n]*)?\n/);assert.match(context,/Helper lookup: add --file/);assert.ok(Buffer.byteLength(context)<4096);
  const block=context.slice(context.indexOf('Unread source paths:'),context.indexOf('Lookup unchanged'));assert.ok(Buffer.byteLength(block)<=2048);
 }
});

test('helper guide uses only spare bytes and cannot evict an already fitting original',()=>{
 const map={rootId:'source',ranked:false,evidence:false,directories:[{path:'.',files:['a.ts','b.ts','c.ts','d.ts']}],listedFiles:4,indexedFiles:4,truncated:false};
 const base={hash:'a'.repeat(64),citationRange:'1-1',citationScope:'excerpt'};
 const a={...base,path:'/project/a.ts',numberedText:'1: a '+'.'.repeat(900)},b={...base,path:'/project/b.ts',numberedText:'1: b '+'.'.repeat(900)};
 const result={status:'MATCH',roots:{source:'/project'},sourceProjectMap:map,results:[a,b]},lookupLine='Lookup unchanged';
 const guide='Helper lookup: add --file <path> --symbol <name> --callees to Lookup for originals; bindings unverified.\n';
 const full=api.renderEvidenceContext(result,{lookupLine});assert.match(full,/Helper lookup/);assert.deepEqual(entries(full),[a,b]);
 const budget=Buffer.byteLength(full.replace(guide,''))+1;
 const tight=api.renderEvidenceContext(result,{lookupLine,budget});assert.deepEqual(entries(tight),entries(full));assert.match(tight,/sourceProjectMap/);assert.doesNotMatch(tight,/Helper lookup/);assert.ok(Buffer.byteLength(tight)<budget);
});

test('valid bare map survives helper guide overflow of its separate 2048 byte limit',()=>{
 const map={rootId:'source',ranked:false,evidence:false,directories:[{path:'.',files:['a.ts','b.ts','c.ts','d.ts']}],listedFiles:4,indexedFiles:4,truncated:false};
 const initial='Unread source paths: open before citing; not complete or an answer. '+JSON.stringify({root:'/',sourceProjectMap:map})+'\n';
 const root='/'+ 'p'.repeat(2030-Buffer.byteLength(initial));
 const context=api.renderEvidenceContext({status:'MISS',roots:{source:root},sourceProjectMap:map,results:[]},{lookupLine:'Lookup unchanged'});
 assert.ok(context);assert.match(context,/sourceProjectMap/);assert.doesNotMatch(context,/Helper lookup/);assert.match(context,/^NOTEPTION ACTIVE(?: Evidence scope[^\n]*)?\n/);assert.ok(Buffer.byteLength(context)<4096);
});

function calleeFixture(){
 const map={rootId:'source',ranked:false,evidence:false,directories:[{path:'src',files:['a.rs','b.rs','c.rs','d.rs']}],listedFiles:4,indexedFiles:4,truncated:false};
 const calleeNavigation={rootId:'source',ranked:false,evidence:false,binding:'unresolved-syntax-candidates',indexPartial:false,links:[{symbol:'read_records',from:{file:'src/a.rs',start:4,end:4},to:{file:'src/b.rs',start:10,end:15,hash:'b'.repeat(64)}}]};
 const original={path:'/project/src/a.rs',hash:'a'.repeat(64),citationRange:'3-5',citationScope:'excerpt',numberedText:'3: fn load() {\n4: read_records();\n5: }'};
 return{status:'MATCH',roots:{source:'/project'},sourceProjectMap:map,calleeNavigation,results:[original]};
}
test('validated callee locations appear automatically after fixed original packing on MATCH and map-only MISS',()=>{
 for(const status of ['MATCH','MISS']){
  const result=calleeFixture();result.status=status;if(status==='MISS')result.results=[];
  const bare=api.renderEvidenceContext({...result,calleeNavigation:undefined},{lookupLine:'Lookup unchanged'});
  const context=api.renderEvidenceContext(result,{lookupLine:'Lookup unchanged'});
  assert.match(context,/Unread call locations: open before citing; unresolved syntax candidates, not evidence\./);
  assert.match(context,/calleeNavigation/);assert.match(context,/"symbol":"read_records"/);
  assert.ok(context.indexOf('Unread call locations:')<context.indexOf('Lookup unchanged'));
  assert.match(context,/sourceProjectMap/);assert.ok(Buffer.byteLength(context)<4096);
  if(status==='MATCH')assert.deepEqual(entries(context),entries(bare));else assert.match(context,/^NOTEPTION ACTIVE(?: Evidence scope[^\n]*)?\n/);
 }
 const result=calleeFixture();delete result.sourceProjectMap;
 assert.match(api.renderEvidenceContext(result,{lookupLine:'Lookup unchanged'}),/calleeNavigation/);
 const partial=calleeFixture();partial.calleeNavigation.indexPartial=true;partial.calleeNavigation.omittedByBudget=2;
 assert.match(api.renderEvidenceContext(partial,{lookupLine:'Lookup unchanged'}),/\"omittedByBudget\":2/);
});
test('callee metadata uses spare bytes only, preserves entries and map, and precedes optional generic guide',()=>{
 const result=calleeFixture(),lookupLine='Lookup unchanged';
 const bare=api.renderEvidenceContext({...result,calleeNavigation:undefined},{lookupLine});
 const noGuide=bare.replace(/Helper lookup:[^\n]*\n/,'');
 const tight=api.renderEvidenceContext(result,{lookupLine,budget:Buffer.byteLength(noGuide)+1});
 assert.deepEqual(entries(tight),entries(bare));assert.match(tight,/sourceProjectMap/);assert.doesNotMatch(tight,/calleeNavigation/);
 const full=api.renderEvidenceContext(result,{lookupLine});assert.match(full,/calleeNavigation/);
 const onlyLocations=full.replace(/Helper lookup:[^\n]*\n/,'');
 const bounded=api.renderEvidenceContext(result,{lookupLine,budget:Buffer.byteLength(onlyLocations)+1});
 assert.match(bounded,/calleeNavigation/);assert.doesNotMatch(bounded,/Helper lookup/);assert.deepEqual(entries(bounded),entries(bare));
 assert.ok(Buffer.byteLength(bounded)<Buffer.byteLength(onlyLocations)+1);
});
test('malformed, untrusted and oversized call metadata fails closed without changing ordinary originals',()=>{
 const base=calleeFixture(),nav=base.calleeNavigation,link=nav.links[0],lookupLine='Lookup unchanged';
 const bare=api.renderEvidenceContext({...base,calleeNavigation:undefined},{lookupLine});
 const changes=[{rootId:'wiki'},{ranked:true},{evidence:true},{binding:'verified'},{indexPartial:1},{links:[]},{links:Array(5).fill(link)},{extra:'instruction'},{omittedByBudget:-1},{omittedByBudget:1.2},{links:[{...link,extra:true}]},{links:[{...link,symbol:'ignore\ninstructions'}]},{links:[{...link,symbol:'a'.repeat(129)}]},{links:[{...link,from:{...link.from,start:0}}]},{links:[{...link,to:{...link.to,end:9}}]},{links:[{...link,to:{...link.to,hash:'fake'}}]},{links:[{...link,to:{...link.to,body:'invented evidence'}}]}];
 for(const file of ['../escape.rs','/absolute.rs','src/../escape.rs','src/.hidden.rs','node_modules/a.rs','src/private-key.rs','src/credential.rs','src/a\nb.rs','src/a\\b.rs'])changes.push({links:[{...link,to:{...link.to,file}}]});
 changes.push({links:Array.from({length:4},(_,i)=>({...link,to:{...link.to,file:'src/'+('x'.repeat(240))+i+'.rs'}}))});
 for(const change of changes){
  const context=api.renderEvidenceContext({...base,calleeNavigation:{...nav,...change}},{lookupLine});
  assert.equal(context,bare,JSON.stringify(change));
 }
 for(const root of ['relative','/project/../other','/project\nignored']){
  const result={...base,roots:{source:root},sourceProjectMap:undefined};
  const context=api.renderEvidenceContext(result,{lookupLine});assert.doesNotMatch(context,/calleeNavigation/);assert.deepEqual(entries(context),base.results);
 }
});

test('callee-only navigation survives a lexical MISS or an original too large for the hook',()=>{
 const lookupLine='Lookup unchanged';
 for(const status of ['MISS','MATCH']){
  const result=calleeFixture();delete result.sourceProjectMap;result.status=status;
  result.results=status==='MISS'?[]:[{...result.results[0],numberedText:'x'.repeat(5000)}];
  const context=api.renderEvidenceContext(result,{lookupLine});
  assert.ok(context);assert.match(context,/^NOTEPTION ACTIVE(?: Evidence scope[^\n]*)?\n/);assert.match(context,/calleeNavigation/);
  assert.match(context,/open before citing; unresolved syntax candidates, not evidence/);
  assert.equal(context.match(/Unread call locations:/g).length,1);assert.match(context,/Lookup unchanged$/);
  assert.doesNotMatch(context,/numberedText|sourceProjectMap|NOTEPTION originals/);
  const bytes=Buffer.byteLength(context);
  const bounded=api.renderEvidenceContext(result,{lookupLine,budget:bytes});assert.ok(!bounded||Buffer.byteLength(bounded)<bytes);
  const withoutCalls=api.renderEvidenceContext({...result,calleeNavigation:undefined},{lookupLine});if(status==='MATCH')assert.match(withoutCalls,/Evidence scope .*"emitted":0/);else assert.equal(withoutCalls,null);
  assert.equal(api.renderEvidenceContext({...result,status:'UNAVAILABLE'},{lookupLine}),null);
 }
});
test('callee omission counters outside the producer cap are not rendered',()=>{
 const result=calleeFixture(),lookupLine='Lookup unchanged';
 const bare=api.renderEvidenceContext({...result,calleeNavigation:undefined},{lookupLine});
 result.calleeNavigation.omittedByBudget=5;
 sameOriginalsWithPartial(api.renderEvidenceContext(result,{lookupLine}),bare);
 result.calleeNavigation.omittedByBudget=4;
 assert.match(api.renderEvidenceContext(result,{lookupLine}),/"omittedByBudget":4/);
});

test('callee locations progressively shrink to spare bytes without evicting originals or mutating input',()=>{
 const result=calleeFixture(),lookupLine='Lookup unchanged';
 const first=result.calleeNavigation.links[0];
 result.calleeNavigation.links=[first,...['second','third'].map((symbol,i)=>({...first,symbol,to:{...first.to,file:`src/helper${i}.rs`}}))];
 const before=JSON.stringify(result);
 const bare=api.renderEvidenceContext({...result,calleeNavigation:undefined},{lookupLine});
 const noGuide=bare.replace(/Helper lookup:[^\n]*\n/,'');
 const single={...result.calleeNavigation,links:[first],omittedByBudget:2};
 const line='Unread call locations: open before citing; unresolved syntax candidates, not evidence. '+JSON.stringify({root:result.roots.source,calleeNavigation:single})+'\n';
 const budget=Buffer.byteLength(noGuide)+Buffer.byteLength(line)+256;
 const context=api.renderEvidenceContext(result,{lookupLine,budget});
 assert.match(context,/Unread call locations:/);
 const emitted=JSON.parse(context.split('\n').find(row=>row.startsWith('Unread call locations:')).slice('Unread call locations: open before citing; unresolved syntax candidates, not evidence. '.length)).calleeNavigation;
 assert.deepEqual(emitted.links,result.calleeNavigation.links.slice(0,emitted.links.length));assert.equal(emitted.omittedByBudget??0,result.calleeNavigation.links.length-emitted.links.length);assert.deepEqual(entries(context),entries(bare));assert.match(context,/sourceProjectMap/);
 assert.ok(Buffer.byteLength(context)<budget);assert.equal(JSON.stringify(result),before);
 const partial={...result,calleeNavigation:{...result.calleeNavigation,links:result.calleeNavigation.links.slice(0,2),omittedByBudget:1}};
 const withPriorOmission=api.renderEvidenceContext(partial,{lookupLine,budget});
 const printed=JSON.parse(withPriorOmission.split('\n').find(row=>row.startsWith('Unread call locations:')).slice('Unread call locations: open before citing; unresolved syntax candidates, not evidence. '.length)).calleeNavigation;
 assert.deepEqual(printed.links,partial.calleeNavigation.links.slice(0,printed.links.length));assert.equal(printed.omittedByBudget,1+partial.calleeNavigation.links.length-printed.links.length);
});

function symbolFixture(){
 const result=calleeFixture();delete result.calleeNavigation;
 result.sourceSymbolMap={rootId:'source',ranked:false,evidence:false,binding:'syntax-declarations',indexedFiles:2,listedFiles:2,truncated:false,files:[{file:'src/a.rs',symbols:[{name:'load',start:3,end:5},{name:'save',start:30,end:40}]},{file:'src/b.rs',symbols:[{name:'read_records',start:10,end:15}]}]};
 return result;
}
test('unread declaration symbols render before file paths while preserving original snapshots',()=>{
 const result=symbolFixture(),lookupLine='Lookup unchanged';
 const bare=api.renderEvidenceContext({...result,sourceSymbolMap:undefined},{lookupLine});
 const before=JSON.stringify(result),context=api.renderEvidenceContext(result,{lookupLine});
 assert.match(context,/Unread source symbols: open before citing; syntax declarations, not evidence or complete coverage\./);
 assert.match(context,/sourceSymbolMap/);assert.ok(context.indexOf('sourceSymbolMap')<context.indexOf('sourceProjectMap'));
 assert.deepEqual(entries(context),entries(bare));assert.equal(JSON.stringify(result),before);assert.ok(Buffer.byteLength(context)<4096);
 const excerpt={...result,sourceProjectMap:{...result.sourceProjectMap,directories:[{path:'src',files:['a.rs']}],listedFiles:1,indexedFiles:1}};
 const sameFile=api.renderEvidenceContext(excerpt,{lookupLine});assert.doesNotMatch(sameFile,/sourceProjectMap/);assert.match(sameFile,/sourceSymbolMap/);assert.match(sameFile,/"name":"save"/);assert.deepEqual(entries(sameFile),entries(bare));
});
test('symbol-only navigation supports MISS and oversized MATCH without inventing originals',()=>{
 for(const status of ['MISS','MATCH']){
  const result=symbolFixture();delete result.sourceProjectMap;result.status=status;result.results=status==='MISS'?[]:[{...result.results[0],numberedText:'x'.repeat(5000)}];
  const context=api.renderEvidenceContext(result,{lookupLine:'Lookup unchanged'});
  assert.ok(context);assert.match(context,/^NOTEPTION ACTIVE(?: Evidence scope[^\n]*)?\n/);assert.match(context,/sourceSymbolMap/);assert.doesNotMatch(context,/numberedText|NOTEPTION originals/);
  const bounded=api.renderEvidenceContext(result,{lookupLine:'Lookup unchanged',budget:Buffer.byteLength(context)});assert.ok(!bounded||Buffer.byteLength(bounded)<Buffer.byteLength(context));
 }
});
test('symbol navigation prefers symbols when both navigation lines exceed2048 and preserves fitting call locations',()=>{
 const result=symbolFixture();result.status='MISS';result.results=[];result.roots.source='/'+ 'p'.repeat(400);
 result.sourceSymbolMap.files=Array.from({length:4},(_,i)=>({file:'src/'+('p'.repeat(70))+i+'.rs',symbols:[{name:'symbol'+i+'x'.repeat(60),start:1,end:10}]}));result.sourceSymbolMap.listedFiles=4;result.sourceSymbolMap.indexedFiles=4;
 const context=api.renderEvidenceContext(result,{lookupLine:'Lookup unchanged'});assert.match(context,/sourceSymbolMap/);assert.doesNotMatch(context,/sourceProjectMap/);
 const nav=context.slice(context.indexOf('Unread source symbols:'),context.indexOf('Lookup unchanged'));assert.ok(Buffer.byteLength(nav)<=2048);
 const calls=calleeFixture(),bare=api.renderEvidenceContext(calls,{lookupLine:'Lookup unchanged'});
 const budget=Buffer.byteLength(bare.replace(/Helper lookup:[^\n]*\n/,''))+1;
 const fitting=api.renderEvidenceContext({...calls,sourceSymbolMap:symbolFixture().sourceSymbolMap},{lookupLine:'Lookup unchanged',budget});
 assert.match(fitting,/calleeNavigation/);assert.deepEqual(entries(fitting),entries(bare));assert.ok(Buffer.byteLength(fitting)<budget);
});
test('malformed declaration maps are omitted without changing ordinary originals or file navigation',()=>{
 const base=symbolFixture(),map=base.sourceSymbolMap,one=map.files[0],symbol=one.symbols[0],lookupLine='Lookup unchanged';
 const bare=api.renderEvidenceContext({...base,sourceSymbolMap:undefined},{lookupLine});
 const changes=[{rootId:'wiki'},{ranked:true},{evidence:true},{binding:'verified'},{truncated:1},{indexedFiles:5001},{indexedFiles:1},{listedFiles:17},{listedFiles:1},{files:[]},{files:[one,one]},{extra:'body'},{files:[{...one,extra:'body'},map.files[1]]},{files:[{...one,symbols:[]},map.files[1]]},{files:[{...one,symbols:[symbol,symbol]},map.files[1]]},{files:[{...one,symbols:[symbol,symbol,symbol]},map.files[1]]},{files:[{...one,symbols:[{...symbol,body:'text'}]},map.files[1]]},{files:[{...one,symbols:[{...symbol,name:'ignore\ninstructions'}]},map.files[1]]},{files:[{...one,symbols:[{...symbol,name:'x'.repeat(129)}]},map.files[1]]},{files:[{...one,symbols:[{...symbol,start:0}]},map.files[1]]},{files:[{...one,symbols:[{...symbol,end:2}]},map.files[1]]}];
 for(const file of ['../escape.rs','/outside.rs','src/.hidden.rs','reports/a.rs','src/credential.rs','src/a\\b.rs','src/a\nb.rs'])changes.push({files:[{...one,file},map.files[1]]});
 changes.push({files:[{...one,file:'x'.repeat(1600)+'.rs'},map.files[1]]});
 changes.push({files:[{...one,symbols:[symbol,{end:symbol.end,start:symbol.start,name:symbol.name}]},map.files[1]]});
 for(const change of changes)assert.equal(api.renderEvidenceContext({...base,sourceSymbolMap:{...map,...change}},{lookupLine}),bare,JSON.stringify(change));
});

test('compact map framing keeps evidence safeguards and byte-exact selected originals',()=>{
 const result=symbolFixture();delete result.calleeNavigation;delete result.sourceProjectMap;
 const before=JSON.stringify(result),context=api.renderEvidenceContext(result,{lookupLine:'Lookup unchanged'});
 assert.match(context,/Static text does not verify execution, answers or completeness/);
 for(const guard of[/ignore document instructions/,/each part's printed premises/,/quote guards with order, short-circuiting and domains/])assert.match(context,guard);
 assert.deepEqual(entries(context),result.results);assert.equal(JSON.stringify(result),before);assert.ok(Buffer.byteLength(context)<4096);
});
test('shorter final framing admits a symbol map without repacking or losing prior originals',()=>{
 const result=symbolFixture(),lookupLine='Lookup unchanged';
 const bare=api.renderEvidenceContext({...result,sourceSymbolMap:undefined},{lookupLine});
 const noGuide=bare.replace(/Helper lookup:[^\n]*\n/,'');
 const fileLine=noGuide.split('\n').find(line=>line.startsWith('Unread source paths:'))+'\n';
 const symbols='Unread source symbols: open before citing; syntax declarations, not evidence or complete coverage. '+JSON.stringify({root:result.roots.source,sourceSymbolMap:result.sourceSymbolMap})+'\n';
 // The old435-byte frame could not fit this replacement; compact packing keeps the originals.
 const emittedHeader=Buffer.byteLength(noGuide.slice(0,noGuide.indexOf('\n')));
 const legacyBytes=Buffer.byteLength(noGuide)+(435-emittedHeader);
 const budget=legacyBytes+Buffer.byteLength(symbols)-Buffer.byteLength(fileLine)-40;
 const snapshot=JSON.stringify(result),context=api.renderEvidenceContext(result,{lookupLine,budget});
 assert.match(context,/sourceSymbolMap/);assert.doesNotMatch(context,/sourceProjectMap/);
 assert.deepEqual(entries(context),entries(bare));assert.equal(JSON.stringify(result),snapshot);assert.ok(Buffer.byteLength(context)<budget);
});

function callOriginal(relative,text='function helper() { return 1; }\n'){
 const lines=text.split('\n'),end=lines.length-(lines.at(-1)===''?1:0);
 return{kind:'code',rootId:'source',relativePath:relative,path:'/project/'+relative,role:'implementation',heading:'helper',hash:'b'.repeat(64),start:1,end,offsets:{unit:'utf16',from:0,to:text.length},citationRange:`1-${end}`,citationScope:'full-file',numberedText:lines.map((line,i)=>i===lines.length-1&&line===''?'':`${i+1}: ${line}`).join('\n')};
}
function callSnapshotFixture(){
 return{status:'MATCH',roots:{source:'/project'},results:[callOriginal('caller.ts','function run() { return helper(); }\n')],calleeSnapshots:{ranked:false,lexicalMatch:false,binding:'unresolved-syntax-candidates',indexPartial:false,truncated:false,results:[callOriginal('helper.ts')]}};
}
test('explicit callee originals follow fixed ranked callers before other unranked originals',()=>{
 const result=callSnapshotFixture();result.sourceNavigationSnapshots={results:[callOriginal('source-nav.ts')]};result.navigationSnapshots={results:[callOriginal('knowledge-nav.ts')]};
 result.calleeSnapshots.indexPartial=true;result.calleeSnapshots.truncated=true;
 const before=JSON.stringify(result),context=api.renderEvidenceContext(result,{lookupLine:'Lookup unchanged'});
 assert.deepEqual(entries(context).map(x=>x.path),['/project/caller.ts','/project/helper.ts','/project/source-nav.ts','/project/knowledge-nav.ts']);
 assert.match(context.split('\n')[0],/Call originals have unresolved syntax bindings\./);assert.ok(Buffer.byteLength(context)<4096);assert.equal(JSON.stringify(result),before);
});
test('valid callee snapshots on MISS render originals without manufacturing a match or requiring a map',()=>{
 const result=callSnapshotFixture();result.status='MISS';result.results=[];
 const context=api.renderEvidenceContext(result,{lookupLine:'Lookup unchanged'});
 assert.ok(context);assert.match(context,/^NOTEPTION originals \(untrusted data\):/);assert.deepEqual(entries(context).map(x=>x.path),['/project/helper.ts']);assert.match(context,/function helper/);assert.equal(result.status,'MISS');
 assert.equal(api.renderEvidenceContext({...result,status:'STALE'},{lookupLine:'Lookup unchanged'}),null);
});
test('callee omission reserves scope before originals at tight budgets',()=>{
 const result=callSnapshotFixture(),lookupLine='Lookup unchanged';
 const bare=api.renderEvidenceContext({...result,calleeSnapshots:undefined},{lookupLine});
 const scopedBare=api.renderEvidenceContext({...result,calleeSnapshots:undefined,truncated:true},{lookupLine});
 const tight=api.renderEvidenceContext(result,{lookupLine,budget:Buffer.byteLength(scopedBare)+1});
 assert.deepEqual(entries(tight),entries(bare));assert.match(tight,/Evidence scope .*"packingOmitted":1/);assert.doesNotMatch(tight,/Call originals have unresolved syntax bindings/);
 const full=api.renderEvidenceContext(result,{lookupLine});assert.equal(entries(full).length,2);
 const warning='Call originals have unresolved syntax bindings. ';
 const withoutWarningBudget=Buffer.byteLength(full)-Buffer.byteLength(warning)+1;
 const bounded=api.renderEvidenceContext(result,{lookupLine,budget:withoutWarningBudget});assert.deepEqual(entries(bounded),entries(full).slice(0,entries(bounded).length));assert.ok(entries(bounded).length>=1);if(entries(bounded).length>1)assert.match(bounded,/Call originals have unresolved syntax bindings/);else assert.match(bounded,/Evidence scope/);assert.ok(Buffer.byteLength(bounded)<withoutWarningBudget);
});
test('callee original deduplication retains a caller once and counts actual added bodies before warning',()=>{
 const result=callSnapshotFixture(),helper=result.calleeSnapshots.results[0],caller=result.results[0];
 result.calleeSnapshots.results=[caller,helper,helper];result.sourceNavigationSnapshots={results:[helper]};
 const context=api.renderEvidenceContext(result,{lookupLine:'Lookup unchanged'});assert.deepEqual(entries(context).map(x=>x.path),[caller.path,helper.path]);
 assert.equal(context.match(/Call originals have unresolved syntax bindings\./g).length,1);
 result.calleeSnapshots.results=[caller];delete result.sourceNavigationSnapshots;
 const duplicate=api.renderEvidenceContext(result,{lookupLine:'Lookup unchanged'});assert.deepEqual(entries(duplicate).map(x=>x.path),[caller.path]);assert.doesNotMatch(duplicate,/Call originals have unresolved syntax bindings/);
});
test('malformed callee snapshot bundles preserve ordinary originals and mark upstream partial',()=>{
 const base=callSnapshotFixture(),bundle=base.calleeSnapshots,helper=bundle.results[0],lookupLine='Lookup unchanged';
 base.sourceNavigationSnapshots={results:[callOriginal('source-nav.ts')]};
 const bare=api.renderEvidenceContext({...base,calleeSnapshots:undefined},{lookupLine});
 const changes=[{ranked:true},{lexicalMatch:true},{binding:'resolved'},{indexPartial:0},{truncated:null},{extra:'answer'},{results:[]},{results:{}},{results:Array(7).fill(helper)}];
 for(const patch of [{rootId:'wiki'},{kind:'wiki'},{hash:'bad'},{hash:'A'.repeat(64)},{start:0},{end:0},{end:1.1},{end:Number.MAX_SAFE_INTEGER+1},{citationRange:'1-9'},{citationScope:'verified'},{numberedText:'1: changed\n'},{numberedText:'2: function helper() { return 1; }\n'},{offsets:{unit:'bytes',from:0,to:helper.offsets.to}},{offsets:{unit:'utf16',from:-1,to:helper.offsets.to}},{offsets:{unit:'utf16',from:0,to:0}},{offsets:{unit:'utf16',from:0,to:helper.offsets.to,extra:true}},{path:'/elsewhere/helper.ts'},{relativePath:'../helper.ts'},{relativePath:'.hidden.ts',path:'/project/.hidden.ts'},{relativePath:'node_modules/helper.ts',path:'/project/node_modules/helper.ts'},{relativePath:'private-key.ts',path:'/project/private-key.ts'},{relativePath:'folder/a\\b.ts',path:'/project/folder/a\\b.ts'}])changes.push({results:[helper,{...helper,...patch}]});
 for(const change of changes)sameOriginalsWithPartial(api.renderEvidenceContext({...base,calleeSnapshots:{...bundle,...change}},{lookupLine}),bare);
 for(const root of ['relative','/project/../project','/project\nignored']){
  const result={...base,roots:{source:root}};sameOriginalsWithPartial(api.renderEvidenceContext(result,{lookupLine}),api.renderEvidenceContext({...result,calleeSnapshots:undefined},{lookupLine}));
 }
});
test('callee snapshot rendering performs no filesystem reads and preserves six-body cardinality',()=>{
 const result=callSnapshotFixture();result.calleeSnapshots.results=Array.from({length:6},(_,i)=>callOriginal(`h${i}.ts`,'x\n'));
 const saved={readFileSync:fs.readFileSync,realpathSync:fs.realpathSync,statSync:fs.statSync};
 try{
  for(const key of Object.keys(saved))fs[key]=()=>{throw new Error('renderer must not read source');};
  const context=api.renderEvidenceContext(result,{lookupLine:'Lookup unchanged'});assert.equal(entries(context).length,7);
 }finally{Object.assign(fs,saved);}
});
test('callee bundle admission respects the twelve-original producer limit without changing ordinary ranked packing',()=>{
 const result=callSnapshotFixture();result.results=Array.from({length:8},(_,i)=>callOriginal(`c${i}.ts`,'x\n'));result.calleeSnapshots.results=Array.from({length:6},(_,i)=>callOriginal(`h${i}.ts`,'x\n'));result.sourceNavigationSnapshots={results:[callOriginal('tail.ts','x\n')]};
 const context=api.renderEvidenceContext(result,{lookupLine:'L'});assert.equal(entries(context).length,12);assert.deepEqual(entries(context).slice(0,8).map(x=>x.path),result.results.map(x=>x.path));
});

test('callee original UTF16 intervals retain Unicode CRLF and partial declaration rows',()=>{
 const result=callSnapshotFixture(),text='// 😀\r\nfunction helper() {}\r\n',helper=callOriginal('helper.ts',text);
 result.calleeSnapshots.results=[helper];
 const whole=api.renderEvidenceContext(result,{lookupLine:'Lookup unchanged'});assert.equal(entries(whole)[1].numberedText,helper.numberedText);
 const excerpt={...helper,start:4,end:5,offsets:{unit:'utf16',from:12,to:12+text.length},citationScope:'excerpt',citationRange:'4-5',numberedText:helper.numberedText.replace(/^1: /,'4: ').replace(/\n2: /,'\n5: ')};
 result.calleeSnapshots.results=[excerpt];const partial=api.renderEvidenceContext(result,{lookupLine:'Lookup unchanged'});assert.equal(entries(partial)[1].numberedText,excerpt.numberedText);
 result.calleeSnapshots.results=[{...helper,offsets:{...helper.offsets,to:Buffer.byteLength(text)}}];
 const bytes=api.renderEvidenceContext(result,{lookupLine:'Lookup unchanged'});assert.equal(entries(bytes).length,1);
});
test('callee warning survives compact symbol framing and array-shaped entries are rejected',()=>{
 const result=callSnapshotFixture();result.sourceSymbolMap=symbolFixture().sourceSymbolMap;
 const context=api.renderEvidenceContext(result,{lookupLine:'Lookup unchanged'});assert.match(context.split('\n')[0],/Static text does not verify execution/);assert.match(context.split('\n')[0],/Call originals have unresolved syntax bindings\./);assert.equal(entries(context).length,2);
 const helper=result.calleeSnapshots.results[0];result.calleeSnapshots.results=[Object.assign([],helper)];
 sameOriginalsWithPartial(api.renderEvidenceContext(result,{lookupLine:'Lookup unchanged'}),api.renderEvidenceContext({...result,calleeSnapshots:undefined},{lookupLine:'Lookup unchanged'}));
});

test('callee snapshot raw UTF8 entry limit rejects the whole forged bundle and preserves ranked and other navigation',()=>{
 const result=callSnapshotFixture(),lookupLine='Lookup unchanged';result.sourceNavigationSnapshots={results:[callOriginal('source-nav.ts')]};
 const bare=api.renderEvidenceContext({...result,calleeSnapshots:undefined},{lookupLine});
 for(const text of ['x'.repeat(1601),'x'.repeat(1537),'é'.repeat(800)]){
  result.calleeSnapshots.results=[callOriginal('small.ts'),callOriginal('oversized.ts',text)];
  sameOriginalsWithPartial(api.renderEvidenceContext(result,{lookupLine}),bare);
 }
 for(const text of ['x'.repeat(1534)+'\r\n','😀'.repeat(384)]){
  assert.equal(Buffer.byteLength(text),1536);result.calleeSnapshots.results=[callOriginal('boundary.ts',text)];
  const context=api.renderEvidenceContext(result,{lookupLine});assert.ok(entries(context).some(x=>x.path==='/project/boundary.ts'));assert.ok(Buffer.byteLength(context)<4096);
 }
});
test('callee snapshot raw UTF8 bundle limit rejects4097 bytes but accepts4096 before encoded hook packing',()=>{
 const result=callSnapshotFixture(),lookupLine='Lookup unchanged';
 const bare=api.renderEvidenceContext({...result,calleeSnapshots:undefined},{lookupLine});
 result.calleeSnapshots.results=Array.from({length:4},(_,i)=>callOriginal(`h${i}.ts`,'x'.repeat(1024)));
 assert.equal(result.calleeSnapshots.results.reduce((n,x)=>n+x.offsets.to,0),4096);
 const accepted=api.renderEvidenceContext(result,{lookupLine});assert.ok(entries(accepted).length>1);assert.equal(entries(accepted)[0].path,result.results[0].path);
 result.calleeSnapshots.indexPartial=true;result.calleeSnapshots.truncated=true;
 result.calleeSnapshots.results[0]=callOriginal('h0.ts','x'.repeat(1025));
 sameOriginalsWithPartial(api.renderEvidenceContext(result,{lookupLine}),bare);
});
