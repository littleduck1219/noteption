import test from 'node:test';
import assert from 'node:assert/strict';
import { wikiLinks, resolveNoteLink } from '../desktop/src/markdown-links.mjs';

test('Obsidian links transform text nodes while keeping code literal', () => {
  const tree={type:'root',children:[{type:'paragraph',children:[{type:'text',value:'See [[Runbook|실행 안내]] now.'},{type:'inlineCode',value:'[[literal]]'}]},{type:'code',value:'[[literal]]'}]};
  wikiLinks()(tree);
  assert.equal(tree.children[0].children[1].type,'link');
  assert.equal(tree.children[0].children[1].children[0].value,'실행 안내');
  assert.equal(tree.children[0].children[3].type,'inlineCode');
  assert.equal(tree.children[1].value,'[[literal]]');
});
test('relative and wiki navigation stays in scope and rejects ambiguity', () => {
  const a={key:{kind:'wiki',projectId:'a',relative:'Ops/Runbook.md'},path:'/store/a/Ops/Runbook.md'};
  const b={key:{kind:'wiki',projectId:'a',relative:'Ops/Decision.md'},path:'/store/a/Ops/Decision.md'};
  assert.equal(resolveNoteLink([a,b],a.key,'Decision.md').key.relative,b.key.relative);
  assert.equal(resolveNoteLink([a,b],a.key,'wikilink:Runbook').key.relative,a.key.relative);
  assert.equal(resolveNoteLink([a,b],a.key,'../../outside.md'),null);
  const duplicate={...b,key:{...b.key,relative:'Other/Runbook.md'}};
  assert.equal(resolveNoteLink([a,duplicate],a.key,'wikilink:Runbook'),null);
});
test('preview hides frontmatter without changing the raw editor content', async () => {
  const { displayMarkdown } = await import('../desktop/src/markdown-links.mjs');
  const raw = '---\ntitle: Keep\ncustom: true\n---\n# Body\n';
  assert.equal(displayMarkdown(raw), '# Body\n');
  assert.match(raw, /custom: true/);
});
test('link diagnostics distinguish missing documents from ambiguous names', async () => {
  const {noteLinkResult}=await import('../desktop/src/markdown-links.mjs');
  const current={kind:'wiki',projectId:'a',relative:'Home.md'};
  const entries=['Ops/Runbook.md','Other/Runbook.md'].map(relative=>({key:{...current,relative}}));
  assert.deepEqual(noteLinkResult(entries,current,'wikilink:Runbook'),{entry:null,reason:'ambiguous',count:2});
  assert.deepEqual(noteLinkResult(entries,current,'wikilink:Missing'),{entry:null,reason:'missing',count:0});
  assert.equal(noteLinkResult(entries,current,'Ops/Runbook.md').entry,entries[0]);
  assert.equal(noteLinkResult(entries,current,'javascript:alert(1)').reason,'missing');
  assert.equal(noteLinkResult(entries,current,'%zz').reason,'missing');
});
test('Runbook review warning requires its filename and an actual review marker', async () => {
  const {runbookNeedsReview}=await import('../desktop/src/markdown-links.mjs');
  assert.equal(runbookNeedsReview('90 Operations/📗 demo Runbook.md','<!-- NOTEPTION_RUNBOOK_REVIEW_REQUIRED -->'),true);
  assert.equal(runbookNeedsReview('90 Operations/📗 demo Runbook.md','- Runtime: 미확인.'),true);
  assert.equal(runbookNeedsReview('90 Operations/📗 demo Runbook.md','미확인 항목은 검토를 끝냈습니다.'),false);
  assert.equal(runbookNeedsReview('Other.md','<!-- NOTEPTION_RUNBOOK_REVIEW_REQUIRED -->'),false);
});
