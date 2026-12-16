import test from 'node:test';
import assert from 'node:assert/strict';
import {markdownBlocks} from '../desktop/src/markdown-preview.mjs';
test('large previews bound parsing and preserve every raw character', () => {
  const content=Array.from({length:1000},(_,i)=>`# Section ${i}\n\nParagraph ${i}\n\n`).join('');
  const pages=markdownBlocks(content);
  assert.ok(pages.length>1);assert.equal(pages.map(p=>p.content).join(''),content);
  assert.ok(pages.filter(p=>!p.raw).every(p=>p.content.length<=12000 && p.content.split('\n').length<=200));
});
test('fenced blocks stay indivisible and oversized blocks use raw rendering', () => {
  const content='Intro\n\n```js\n'+('x\n\n'.repeat(300))+'```\n\nAfter';
  const pages=markdownBlocks(content,100,20);
  assert.equal(pages.map(p=>p.content).join(''),content);
  const raw=pages.find(p=>p.raw);assert.ok(raw.content.startsWith('```js'));assert.ok(raw.content.includes('```\n'));
  assert.ok(pages.at(-1).content.includes('After'));
});
test('small documents retain trailing-newline and empty-content behavior', () => {
  for(const content of ['', 'a', 'a\n', 'a\n\n', '---\nheading\n---\n'])assert.equal(markdownBlocks(content).map(p=>p.content).join(''),content);
});

import { markdownDefinitions, headingSlug, nextHeadingId, scheduleMarkdownBlocks } from '../desktop/src/markdown-preview.mjs';
test('loose lists and nested fenced content stay in one bounded parse or raw block', () => {
  const content = '- first\n\n  continued\n\n- second\n\n    code\n\nAfter\n';
  const blocks = markdownBlocks(content, 30);
  assert.equal(blocks[0].content, content.slice(0, content.indexOf('After')));
  assert.equal(blocks[0].raw, true);
  assert.equal(blocks.map(block => block.content).join(''), content);
});
test('reference definitions retain continued destinations and ignore fenced examples', () => {
  assert.equal(markdownDefinitions('```\n[fake]: bad\n```\n[real]:\n  target.md\n  "Title"\n\ntext'), '[real]:\n  target.md\n  "Title"');
  assert.equal(markdownDefinitions('[real]: target.md\n  following paragraph'), '[real]: target.md');
  assert.equal(headingSlug('한글 Heading!'), '한글-heading');
});
test('progressive parses schedule one block per task and cancel stale generations', () => {
  const tasks = []; const ready = [];
  const stop = scheduleMarkdownBlocks(4, count => ready.push(count), callback => { tasks.push(callback); return callback; }, () => {});
  assert.deepEqual(ready, []);
  tasks.shift()(); assert.deepEqual(ready, [2]);
  tasks.shift()(); assert.deepEqual(ready, [2, 3]);
  stop(); tasks.shift()(); assert.deepEqual(ready, [2, 3]);
});

test('heading identifiers remain unique across chunk boundaries and suffix collisions', () => {
  const counts = {};
  assert.deepEqual(['Same', 'Same', 'Same-1', 'Same'].map(text => nextHeadingId(counts, headingSlug(text))), ['same', 'same-1', 'same-1-1', 'same-2']);
});

import { markdownBlockKeys, markdownBlockReady } from '../desktop/src/markdown-preview.mjs';
test('block identities survive leading insertions and distinguish duplicate content', () => {
  const before = [{content: 'first'}, {content: 'same'}, {content: 'same'}, {content: 'last'}];
  const keys = markdownBlockKeys(before);
  const inserted = markdownBlockKeys([{content: 'inserted'}, ...before]);
  assert.deepEqual(inserted.slice(1), keys);
  assert.equal(new Set(keys).size, before.length);
  assert.notEqual(markdownBlockKeys([{content: 'edited'}])[0], keys[0]);
});
test('changed preceding headings invalidate ready snapshots without parsing all cached blocks', () => {
  const oldCounts = JSON.stringify({});
  const changedCounts = {heading: 1};
  const blocks = Array.from({length: 40}, (_, index) => index);
  assert.ok(blocks.every(index => markdownBlockReady(index, 1, oldCounts, {})), 'unchanged cached blocks can remain mounted');
  assert.deepEqual(blocks.filter(index => markdownBlockReady(index, 1, oldCounts, changedCounts)), [0], 'leading heading edit initially permits only one changed parse');
  const tasks = []; const counts = [];
  scheduleMarkdownBlocks(40, count => counts.push(count), callback => { tasks.push(callback); return callback; }, () => {});
  tasks.shift()();
  assert.deepEqual(counts, [2]);
  assert.deepEqual(blocks.filter(index => markdownBlockReady(index, counts[0], oldCounts, changedCounts)), [0, 1], 'one timer advances only one invalidated block');
  assert.equal(markdownBlockReady(20, 1, JSON.stringify(changedCounts), changedCounts), true, 'reprepared chunks retain their memoized render');
});
