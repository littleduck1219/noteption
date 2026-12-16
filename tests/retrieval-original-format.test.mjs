import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { queryMemory, readMemory, retrieveMemory } from '../lib/retrieval.mjs';

function fixture(t) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'noteption-format-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const root = path.join(home, 'knowledge'), wiki = path.join(root, 'Projects/Example'), source = path.join(home, 'source'), configDir = path.join(home, '.noteption');
  for (const p of [wiki, source, configDir, path.join(root, 'Cheatsheets')]) fs.mkdirSync(p, { recursive: true });
  fs.writeFileSync(path.join(configDir, 'projects.json'), JSON.stringify([{ id:'p1', name:'Example', projectPath:source, wikiRoot:wiki, storageRoot:root }]));
  fs.writeFileSync(path.join(configDir, 'config.json'), JSON.stringify({ storage:{ version:1, root, kind:'directory', projectsRoot:'Projects', cheatsheetsRoot:'Cheatsheets', atlas:{enabled:false} } }));
  return { home, root, wiki, source, configDir, args:{home, projectPath:source, budget:12000} };
}
const sha = text => createHash('sha256').update(text).digest('hex');

test('knowledge originals preserve BOM, CRLF, hashes and UTF16 ranges', t => {
  const f = fixture(t), file = path.join(f.wiki, 'Guide.md');
  fs.writeFileSync(file, '\ufeff---\r\nsecretmarker: hiddenmetadata\r\n---\r\n# Guide\r\nneedle 😀 instructions\r\n');
  const raw = fs.readFileSync(file, 'utf8');
  const result = retrieveMemory({...f.args, mode:'knowledge', query:'needle'}).results[0];
  assert.equal(result.text, raw);
  assert.equal(result.hash, sha(fs.readFileSync(file)));
  assert.deepEqual(result.offsets, {unit:'utf16', from:0, to:raw.length});
  const chunk = queryMemory({...f.args, query:'needle'}).results[0];
  const ref = JSON.parse(Buffer.from(chunk.ref, 'base64url').toString('utf8'));
  assert.equal(ref.from, raw.indexOf('# Guide'));
  assert.equal(chunk.text, raw.slice(ref.from, ref.to));
  assert.equal(readMemory({...f.args, ref:chunk.ref}).hash, sha(raw));
  assert.equal(queryMemory({...f.args, query:'hiddenmetadata'}).status, 'MISS');
});

test('BOM JSON registry and config retain shared reference compatibility', t => {
  const f = fixture(t);
  for (const name of ['projects.json', 'config.json']) {
    const file = path.join(f.configDir, name);
    fs.writeFileSync(file, '\ufeff' + fs.readFileSync(file, 'utf8'));
  }
  fs.writeFileSync(path.join(f.root, 'Cheatsheets/Ref.md'), '# Reference\nsharedneedle\n');
  const result = queryMemory({...f.args, scope:'cheatsheet', query:'sharedneedle'});
  assert.equal(result.status, 'MATCH');
  assert.equal(result.results[0].kind, 'cheatsheet');
  assert.deepEqual(result.warnings, []);
});

for (const scalar of ["'RETIRED'", '"archived"', 'SUPERSEDED # replaced', "'retired' # replaced", '"SUPERSEDED" # replaced']) {
  test(`inactive leading frontmatter excludes ${scalar}`, t => {
    const f = fixture(t);
    fs.writeFileSync(path.join(f.wiki, 'Old.md'), `\ufeff---\r\nstatus: ${scalar}\r\n---\r\n# Old\r\nuniqueneedle\r\n`);
    const result = retrieveMemory({...f.args, mode:'knowledge', query:'uniqueneedle'});
    assert.equal(result.status, 'MISS');
    assert.equal(result.navigationSnapshots?.results?.length ?? 0, 0);
    assert.equal(queryMemory({...f.args, query:'uniqueneedle'}).status, 'MISS');
  });
}

for (const text of ['# Active\nintro\n---\nstatus: retired\nuniqueneedle\n', '---\nstatus: retired-but-useful\n---\n# Active\nuniqueneedle\n', '---\nstatus: "retired"suffix\n---\n# Active\nuniqueneedle\n']) {
  test(`ordinary body or noncanonical state remains searchable: ${JSON.stringify(text)}`, t => {
    const f = fixture(t);
    fs.writeFileSync(path.join(f.wiki, 'Active.md'), text);
    assert.equal(queryMemory({...f.args, query:'uniqueneedle'}).status, 'MATCH');
  });
}

test('source-only original preserves a BOM and CRLF without wiki access', t => {
  const f = fixture(t), file = path.join(f.source, 'plain.md');
  const raw = '\ufeffsourceonlyneedle 😀\r\nsecond line\r\n';
  fs.writeFileSync(file, raw);
  fs.rmSync(f.wiki, {recursive:true});
  const result = retrieveMemory({...f.args, mode:'code', file:'plain.md', query:'sourceonlyneedle'});
  assert.equal(result.status, 'MATCH');
  const original = result.results[0];
  assert.equal(original.text, raw.slice(original.offsets.from, original.offsets.to));
  assert.equal(original.hash, sha(fs.readFileSync(file)));
  assert.equal(original.offsets.to, raw.length);
});

test('unranked navigation snapshots preserve the actual BOM original', t => {
  const f = fixture(t), file = path.join(f.wiki, 'Guide.md');
  const raw = '\ufeff---\nstate: ACTIVE\n---\n# Guide\nordinary instructions\n';
  fs.writeFileSync(file, raw);
  const result = retrieveMemory({...f.args, mode:'knowledge', query:'missinguniqueterm'});
  assert.equal(result.status, 'MISS');
  const original = result.navigationSnapshots.results[0];
  assert.equal(original.text, raw);
  assert.equal(original.hash, sha(fs.readFileSync(file)));
  assert.deepEqual(original.offsets, {unit:'utf16', from:0, to:raw.length});
});

test('inactive state key accepts case, tabs and whitespace-separated YAML comments', t => {
  const f = fixture(t);
  fs.writeFileSync(path.join(f.wiki, 'Old.md'), "---\nstate:\t'ARCHIVED'\t# obsolete\n---\nneedle\n");
  assert.equal(queryMemory({...f.args, query:'needle'}).status, 'MISS');
});

for (const scalar of ['retired#literal', '"retired"#invalidcomment', '[retired]', '|\n  retired']) {
  test(`unsupported or noncanonical scalar is not classified inactive: ${scalar}`, t => {
    const f = fixture(t);
    fs.writeFileSync(path.join(f.wiki, 'Current.md'), `---\nstatus: ${scalar}\n---\nneedle\n`);
    assert.equal(queryMemory({...f.args, query:'needle'}).status, 'MATCH');
  });
}

test('BOM before a first-line heading preserves the heading, original ranges and ref', t => {
  const f = fixture(t), file = path.join(f.wiki, 'Filename.md');
  const raw = '\ufeff# Actual Heading\r\nheadingneedle 😀\r\n';
  fs.writeFileSync(file, raw);
  const chunk = queryMemory({...f.args, query:'headingneedle'}).results[0];
  assert.equal(chunk.heading, 'Actual Heading');
  const ref = JSON.parse(Buffer.from(chunk.ref, 'base64url').toString('utf8'));
  assert.equal(ref.from, 0);
  assert.equal(ref.to, raw.length);
  assert.equal(chunk.text, raw);
  assert.equal(readMemory({...f.args, ref:chunk.ref}).hash, sha(fs.readFileSync(file)));
});

for (const [open, close] of [['---  ', '---\t'], ['---\t', '---  ']]) {
  test(`frontmatter delimiters accept horizontal trailing whitespace ${JSON.stringify([open, close])}`, t => {
    const f = fixture(t), file = path.join(f.wiki, 'Guide.md');
    const raw = `\ufeff${open}\r\nprivatefield: metadataneedle\r\n${close}\r\n# Guide\r\nbodyneedle 😀\r\n`;
    fs.writeFileSync(file, raw);
    assert.equal(queryMemory({...f.args, query:'metadataneedle'}).status, 'MISS');
    const chunk = queryMemory({...f.args, query:'bodyneedle'}).results[0];
    assert.ok(chunk);
    const ref = JSON.parse(Buffer.from(chunk.ref, 'base64url').toString('utf8'));
    assert.equal(ref.from, raw.indexOf('# Guide'));
    assert.equal(chunk.text, raw.slice(ref.from, ref.to));
    assert.equal(readMemory({...f.args, ref:chunk.ref}).hash, sha(fs.readFileSync(file)));
    fs.writeFileSync(file, `\ufeff${open}\r\nstatus: retired\r\n${close}\r\nbodyneedle\r\n`);
    assert.equal(queryMemory({...f.args, query:'bodyneedle'}).status, 'MISS');
  });
}

test('heading-only documents remain empty with or without a leading BOM', t => {
  const f = fixture(t), file = path.join(f.wiki, 'Empty.md');
  for (const prefix of ['', '\ufeff']) {
    fs.writeFileSync(file, `${prefix}# headingonlyneedle\n`);
    assert.equal(queryMemory({...f.args, query:'headingonlyneedle'}).status, 'MISS');
  }
});

test('a literal BOM before a body hash after frontmatter remains original data', t => {
  const f = fixture(t), file = path.join(f.wiki, 'Body.md');
  const raw = '---\nstate: ACTIVE\n---\n\ufeff# literalbodyneedle\n';
  fs.writeFileSync(file, raw);
  const chunk = queryMemory({...f.args, query:'literalbodyneedle'}).results[0];
  assert.ok(chunk);
  assert.equal(chunk.text, '\ufeff# literalbodyneedle\n');
  const ref = JSON.parse(Buffer.from(chunk.ref, 'base64url').toString('utf8'));
  assert.equal(ref.from, raw.indexOf('\ufeff'));
  assert.equal(readMemory({...f.args, ref:chunk.ref}).hash, sha(raw));
});

for (const [name, raw, query] of [
  ['limits.h', '# define LIMIT 2048\n# define OTHER 1\n', 'LIMIT'],
  ['comment.py', '# commentneedle instructions\n', 'commentneedle'],
  ['comment.sh', '# shellneedle instructions\n', 'shellneedle'],
]) {
  test(`non-Markdown source hash lines remain searchable originals: ${name}`, t => {
    const f = fixture(t), file = path.join(f.source, name);
    fs.writeFileSync(file, raw);
    fs.rmSync(f.wiki, {recursive:true});
    const result = retrieveMemory({...f.args, mode:'code', file:name, query});
    assert.equal(result.status, 'MATCH');
    const original = result.results[0];
    assert.equal(original.text, raw);
    assert.equal(original.hash, sha(fs.readFileSync(file)));
    assert.deepEqual(original.offsets, {unit:'utf16', from:0, to:raw.length});
  });
}

test('Markdown source heading-only behavior remains empty regardless of extension case', t => {
  const f = fixture(t);
  fs.writeFileSync(path.join(f.source, 'Empty.MD'), '# headingonlyneedle\n');
  fs.rmSync(f.wiki, {recursive:true});
  assert.equal(retrieveMemory({...f.args, mode:'code', file:'Empty.MD', query:'headingonlyneedle'}).status, 'MISS');
});
