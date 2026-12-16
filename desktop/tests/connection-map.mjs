import assert from 'node:assert/strict';
import { build } from 'vite';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { resolve } from 'node:path';
import { mkdtemp } from 'node:fs/promises';
import { rmSync } from 'node:fs';
const outDir = await mkdtemp(resolve('.ui-test-'));
process.on('exit', () => { rmSync(outDir, { recursive: true, force: true }); });
await build({ configFile: false, logLevel: 'error', build: { ssr: true, outDir, emptyOutDir: true, rollupOptions: { input: { ConnectionMap: resolve('src/ConnectionMap.tsx'), motion: resolve('src/motion.ts'), Button: resolve('src/Button.tsx'), Markdown: resolve('src/Markdown.tsx') }, external: ['react', 'react/jsx-runtime'] } } });
const { default: Map } = await import(`${outDir}/ConnectionMap.js`);
const html = renderToStaticMarkup(React.createElement(Map, { title: '관계', source: '<문서>', disabled: true, nodes: [
  { id: 'new', title: '새 연결', connected: true, toggle: true, saved: false, onClick() {} },
  { id: 'removed', title: '해제한 연결', connected: false, toggle: true, saved: true, onClick() {} },
  { id: 'open', title: '문서 열기', onClick() {} },
] }));
assert.equal((html.match(/map-branch[^"<>]*pending/g) ?? []).length, 2, 'both added and removed relations show unsaved state');
assert.equal((html.match(/aria-pressed=/g) ?? []).length, 2, 'navigation nodes do not claim a relationship');
assert.equal((html.match(/aria-disabled="true"/g) ?? []).length, 3, 'busy state marks all graph actions unavailable');
assert.equal((html.match(/ disabled=/g) ?? []).length, 0, 'unavailable actions retain native keyboard focus');
assert.equal((html.match(/role="tooltip"/g) ?? []).length, 3, 'each unavailable action has one reason');
assert.equal((html.match(/role="group"/g) ?? []).length, 0, 'named buttons receive focus directly');
assert.ok(html.includes('&lt;문서&gt;'), 'document titles remain escaped');
assert.ok(html.includes('열기'), 'navigation is distinct from persisted relationships');
const states = renderToStaticMarkup(React.createElement(Map,{title:'상태',source:'저장소',nodes:['connected','disconnected','adding','removing','missing','unknown','unavailable','navigation'].map(state=>({id:state,title:state,state,onClick(){}}))}));
for (const label of ['Connected','Not connected','To connect','To disconnect','Needs attention','Checking','Unavailable','Open']) assert.ok(states.includes(label), label);
assert.ok(!states.includes('<svg class="map-edge"')&&!states.includes('pathLength='), 'connectors are node-owned CSS edges, never branch-height scaled SVGs');
const nested = renderToStaticMarkup(React.createElement(Map,{title:'계층',source:'루트',hideHeading:true,nodes:[{id:'parent',title:'부모',detail:'긴 경로 / 프로젝트 / 문서',state:'connected',onClick(){},children:[{id:'child',title:'자식',state:'invalid',onClick(){}}]}]}));
assert.ok(!nested.includes('map-heading'),'drawer maps can hide redundant headings');
assert.ok(nested.includes('map-source map-source-compact'),'source opts into compact geometry');
assert.match(nested,/class="map-branch connected [^"]*"><button [^>]*class="map-node"/,'state branch directly owns its node and horizontal connector');
assert.match(nested,/<div class="map-children"><div class="map-branch invalid [^"]*"><button [^>]*class="map-node"/,'nested path hierarchy keeps independent state and node ownership');
assert.ok(nested.includes('Invalid path'),'invalid path remains distinct from disconnection');
console.log('Connection map: semantic state, navigation and nested connector ownership checks passed');

const { default: Button, guardActivation } = await import(`${outDir}/Button.js`);
const enabledButton=renderToStaticMarkup(React.createElement(Button,{type:'submit',title:'저장 이유'},'저장'));
const disabledButton=renderToStaticMarkup(React.createElement(Button,{type:'submit',disabled:true,title:'저장 이유','aria-describedby':'existing'},'저장'));
for(const markup of [enabledButton,disabledButton]) assert.ok(markup.startsWith('<button ')&&markup.endsWith('</button>'),'availability keeps the same native root');
assert.ok(disabledButton.includes('type="submit"'),'submit semantics are retained');
assert.ok(!disabledButton.includes('title='),'disabled reason has no duplicate browser tooltip');
assert.ok(disabledButton.includes('aria-describedby="existing '),'existing descriptions are retained');
assert.ok(disabledButton.includes('role="tooltip" aria-hidden="true"'),'reason is excluded from the button name');
assert.ok(!enabledButton.includes('disabled-control'),'enabled buttons do not acquire tooltip positioning');
assert.ok(disabledButton.includes('disabled-control'),'unavailable buttons retain their reason styling');
assert.ok(enabledButton.includes('title="저장 이유"')&&!enabledButton.includes('role="tooltip"'),'enabled tooltip behavior is retained');
for(const [type,key] of [['click',undefined],['keydown','Enter'],['keyup','Enter'],['keydown',' '],['keyup',' ']]){
 let prevented=0,stopped=0,handled=0;
 const event={type,...(key===undefined?{}:{key}),preventDefault(){prevented++;},stopPropagation(){stopped++;}};
 guardActivation(true,event,()=>handled++);
 assert.deepEqual([prevented,stopped,handled],[1,1,0],`${type} ${key??'pointer'} blocks handlers and native activation`);
 guardActivation(false,event,()=>handled++);
 assert.deepEqual([prevented,stopped,handled],[1,1,1],'enabled handler runs without suppressing browser defaults');
}
let tabPrevented=false;
guardActivation(true,{type:'keydown',key:'Tab',preventDefault(){tabPrevented=true;},stopPropagation(){}});
assert.equal(tabPrevented,false,'unavailable buttons do not trap keyboard focus');
console.log('Stable button structure, single description and activation guards: passed');

const { transition } = await import(`${outDir}/motion.js`);
globalThis.document = {};
globalThis.matchMedia = () => ({ matches: false });
let calls = [];
transition(() => calls.push('fallback'));
assert.deepEqual(calls, ['fallback']);
let captures = [];
document.startViewTransition = callback => {
  const record = { callback, skipped: false, finished: new Promise(() => {}), updateCallbackDone: new Promise(() => {}), skipTransition() { this.skipped = true; } };
  captures.push(record); return record;
};
transition(() => calls.push('old'));
transition(() => calls.push('latest'));
assert.equal(captures[0].skipped, true);
captures[0].callback(); captures[1].callback(); captures[1].callback();
assert.deepEqual(calls, ['fallback', 'old', 'latest'], 'interrupted transitions preserve each state update, once');
globalThis.matchMedia = () => ({ matches: true });
transition(() => calls.push('reduced'));
assert.equal(captures.length, 2, 'reduced motion never captures a spatial transition');
assert.equal(calls.at(-1), 'reduced');
globalThis.matchMedia = () => ({ matches: false });
document.startViewTransition = () => { throw Error('unsupported runtime'); };
transition(() => calls.push('recovered'));
assert.equal(calls.at(-1), 'recovered', 'capture failure does not block navigation');
console.log('Motion fallback, rapid interaction and reduced motion: passed');

let rejectedSkipped=false;
document.startViewTransition = callback => { callback(); return {ready:Promise.reject(Error('capture interrupted')),updateCallbackDone:Promise.resolve(),finished:Promise.resolve(),skipTransition(){rejectedSkipped=true;}}; };
transition(()=>calls.push('ready-failure'));await new Promise(resolve=>setTimeout(resolve,0));
assert.equal(rejectedSkipped,true);assert.equal(calls.at(-1),'ready-failure');
console.log('Rejected capture readiness handled without losing state');

const {default: Markdown}=await import(`${outDir}/Markdown.js`);
const longSource='# First heading\n\n'+Array.from({length:2400},(_,index)=>`Paragraph ${index} with complete searchable text.\n\n`).join('')+'## Final heading\n\nLAST_SECTION_SEARCHABLE';
const preview=renderToStaticMarkup(React.createElement(Markdown,{content:longSource,onLink(){}}));
assert.ok(preview.includes('LAST_SECTION_SEARCHABLE'),'last block text is available without page navigation');
assert.ok(preview.includes('id="first-heading"'),'heading anchors exist for prepared blocks');
assert.ok(!preview.includes('markdown-pagination'),'continuous reading has no page controls');
assert.ok(preview.includes('markdown-pending'),'unprepared source remains searchable');
console.log('Continuous Markdown complete-source and first-anchor checks passed');
