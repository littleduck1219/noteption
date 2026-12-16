import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const cli = path.resolve('bin/noteption.mjs');
function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wiki-storage-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const name of ['home', 'store', 'repo']) fs.mkdirSync(path.join(root, name));
  const run = (...args) => spawnSync(process.execPath, [cli, ...args], {
    env: { ...process.env, HOME: path.join(root, 'home'), NOTEPTION_VAULT: '', NOTEPTION_ROOT: '' }, encoding: 'utf8',
  });
  return { root, store: path.join(root, 'store'), repo: path.join(root, 'repo'), run };
}
test('plain storage saves paths and setup uses them without Atlas', t => {
  const f = fixture(t);
  let r = f.run('config', 'set-storage', '--root', f.store, '--projects-root', 'Wiki', '--cheatsheets-root', 'Reference');
  assert.equal(r.status, 0, r.stderr);
  const config = JSON.parse(f.run('config', 'show').stdout);
  assert.equal(config.storage.kind, 'directory');
  assert.equal(config.storage.cheatsheetsRoot, 'Reference');
  r = f.run('setup', '--project-path', f.repo);
  assert.equal(r.status, 0, r.stderr);
  const note = fs.readFileSync(path.join(f.store, 'Wiki/repo/📒 repo.md'), 'utf8');
  assert.doesNotMatch(note, /CMDS:|Atlas:|515|60\.noteption/);
  assert.match(fs.readFileSync(path.join(f.store, 'Wiki/repo/90 Operations/📗 repo Session Brief.md'), 'utf8'), /Wiki\/repo/);
});
test('legacy layout config supplies custom Atlas and issue location', t => {
  const f = fixture(t);
  fs.mkdirSync(path.join(f.root, 'home/.noteption'));
  fs.writeFileSync(path.join(f.root, 'home/.noteption/config.json'), JSON.stringify({ vault: f.store, settingsFolder: 'Settings', extra: 1 }));
  fs.mkdirSync(path.join(f.store, 'Settings'));
  fs.mkdirSync(path.join(f.store, 'Indexes'));
  fs.writeFileSync(path.join(f.store, 'Indexes/Projects.md'), '# Projects\n');
  fs.writeFileSync(path.join(f.store, 'Settings/noteption.json'), JSON.stringify({ projectsRoot: 'Knowledge/Projects', atlas: { enabled: true, property: 'Category', projectConnector: 'Projects', connectorFolder: 'Indexes' } }));
  let r = f.run('setup', '--project-path', f.repo);
  assert.equal(r.status, 0, r.stderr);
  assert.match(fs.readFileSync(path.join(f.store, 'Knowledge/Projects/repo/📒 repo.md'), 'utf8'), /Category:.*Projects/);
  assert.match(fs.readFileSync(path.join(f.store, 'Indexes/Projects.md'), 'utf8'), /Knowledge\/Projects\/repo/);
  r = f.run('record-issue', '--project-name', 'repo', '--project-slug', 'repo', '--title', 'Example', '--summary', 'test', '--error-signature', 'example', '--recognition-rule', 'example');
  assert.equal(r.status, 0, r.stderr);
  assert.ok(fs.existsSync(path.join(f.store, 'Knowledge/Projects/repo/90 Operations/Issues/10 Issue Records/📘 Example.md')));
  r = f.run('config', 'set-storage', '--root', f.store);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(f.run('config', 'show').stdout).extra, 1);
});
test('unsafe paths, slugs and symlink escape fail before writing', t => {
  const f = fixture(t);
  for (const value of ['../outside', '/outside']) {
    assert.notEqual(f.run('config', 'set-storage', '--root', f.store, '--projects-root', value).status, 0);
  }
  fs.symlinkSync(f.repo, path.join(f.store, 'escape'));
  assert.notEqual(f.run('config', 'set-storage', '--root', f.store, '--projects-root', 'escape/wiki').status, 0);
  assert.notEqual(f.run('setup', '--root', f.store, '--project-path', f.repo, '--project-slug', '../escape').status, 0);
  assert.equal(fs.readdirSync(f.repo).length, 0);
});
test('explicit root is independent and dry-run does not modify files', t => {
  const f = fixture(t);
  assert.equal(f.run('config', 'set-storage', '--root', f.store, '--projects-root', 'Custom').status, 0);
  const other = path.join(f.root, 'other'); fs.mkdirSync(other);
  const r = f.run('setup', '--root', other, '--project-path', f.repo, '--dry-run');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /other\/Projects\/repo/);
  assert.equal(fs.readdirSync(other).length, 0);
  assert.equal(fs.readdirSync(f.repo).length, 0);
});
test('missing configuration never falls back to a personal vault', t => {
  const f = fixture(t);
  const r = f.run('setup', '--project-path', f.repo);
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /storage|Storage/);
});
test('custom Atlas, repeated setup and set-vault preserve user content', t => {
  const f = fixture(t);
  fs.mkdirSync(path.join(f.store, 'Index'));
  fs.writeFileSync(path.join(f.store, 'Index/Knowledge.md'), '# Knowledge\n');
  let r = f.run('config', 'set-storage', '--root', f.store, '--kind', 'obsidian', '--atlas-enabled', 'true', '--atlas-property', 'Topic', '--atlas-connector', 'Knowledge', '--atlas-folder', 'Index');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(f.run('setup', '--project-path', f.repo).status, 0);
  const runbook = path.join(f.store, 'Projects/repo/90 Operations/📗 repo Runbook.md');
  fs.writeFileSync(runbook, 'Human content\n');
  assert.equal(f.run('setup', '--project-path', f.repo).status, 0);
  assert.equal(fs.readFileSync(runbook, 'utf8'), 'Human content\n');
  assert.equal(fs.readFileSync(path.join(f.store, 'Index/Knowledge.md'), 'utf8').split('- [[').length, 2);
  assert.match(fs.readFileSync(path.join(f.store, 'Projects/repo/📒 repo.md'), 'utf8'), /Topic:.*Knowledge/);
  assert.equal(f.run('config', 'set-vault', '--vault', f.store).status, 0);
  const config = JSON.parse(f.run('config', 'show').stdout);
  assert.equal(config.vault, f.store);
  assert.equal(config.storage, undefined);
});
test('malformed settings and unsafe nested destination abort', t => {
  const f = fixture(t);
  assert.notEqual(f.run('config', 'set-storage', '--root', f.store, '--atlas-enabled', 'true', '--atlas-connector', 'Index').status, 0);
  assert.equal(f.run('config', 'set-storage', '--root', f.store).status, 0);
  fs.mkdirSync(path.join(f.store, 'Projects/repo'), { recursive: true });
  fs.symlinkSync(f.repo, path.join(f.store, 'Projects/repo/90 Operations'));
  const r = f.run('setup', '--project-path', f.repo);
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /symlink/);
  assert.equal(fs.readdirSync(f.repo).length, 0);
  assert.equal(fs.existsSync(path.join(f.store, 'Projects/repo/📒 repo.md')), false);
});
test('reserved metadata keys and file used as a directory are rejected', t => {
  const f = fixture(t);
  for (const key of ['title', 'tags', 'type', 'created', 'modified']) {
    assert.notEqual(f.run('config', 'set-storage', '--root', f.store, '--atlas-enabled', 'true', '--atlas-property', key, '--atlas-connector', 'Index', '--atlas-folder', 'Indexes').status, 0);
  }
  fs.writeFileSync(path.join(f.store, 'Projects'), 'file');
  assert.notEqual(f.run('config', 'set-storage', '--root', f.store).status, 0);
  fs.unlinkSync(path.join(f.store, 'Projects'));
  assert.equal(f.run('config', 'set-storage', '--root', f.store).status, 0);
  fs.mkdirSync(path.join(f.store, 'Projects/repo'), { recursive: true });
  fs.writeFileSync(path.join(f.store, 'Projects/repo/90 Operations'), 'file');
  assert.notEqual(f.run('setup', '--project-path', f.repo).status, 0);
  assert.equal(fs.existsSync(path.join(f.store, 'Projects/repo/📒 repo.md')), false);
});
test('desktop shared storage fixtures match CLI validation', async t => {
  const { createStorage } = await import('../lib/storage.mjs');
  const f = fixture(t);
  const cases = JSON.parse(fs.readFileSync(new URL('./fixtures/storage-cases.json', import.meta.url), 'utf8'));
  for (const item of cases) {
    const input = { ...item.input, root: f.store };
    if (!item.valid) assert.throws(() => createStorage(input), item.name);
    else {
      const actual = createStorage(input);
      assert.deepEqual(actual.atlas, item.atlas, item.name);
      assert.equal(actual.projectsRoot, input.projectsRoot);
      assert.equal(actual.cheatsheetsRoot, item.expectedCheatsheetsRoot ?? input.cheatsheetsRoot);
    }
  }
});

test('content folder, index switch and sibling cheatsheets normalize consistently', async t => {
  const { createStorage } = await import('../lib/storage.mjs');
  const f = fixture(t);
  const s = createStorage({ root:f.store, contentRoot:'Knowledge', indexEnabled:false, cheatsheetsSeparate:false });
  assert.equal(s.projectsRoot,'Knowledge/Projects');
  assert.equal(s.cheatsheetsRoot,'Knowledge/Cheatsheets');
  assert.equal(s.indexEnabled,false);
  assert.equal(s.indexPath,'Knowledge/Indexes/📕 Projects.md');
  assert.throws(()=>createStorage({root:f.store,contentRoot:'../outside'}));
});
test('separate cheatsheets allow an explicit external folder and preserve legacy paths', async t => {
  const { createStorage } = await import('../lib/storage.mjs');
  const f = fixture(t);const external=path.join(f.root,'external');fs.mkdirSync(external);
  const s=createStorage({root:f.store,contentRoot:'Notes',cheatsheetsSeparate:true,cheatsheetsRoot:external});
  assert.equal(s.cheatsheetsRoot,fs.realpathSync(external));
  assert.equal(s.cheatsheetsSeparate,true);
  const legacy=createStorage({root:f.store,projectsRoot:'Existing/Projects',cheatsheetsRoot:'Reference'});
  assert.equal(legacy.contentRoot,'Existing');assert.equal(legacy.cheatsheetsRoot,'Reference');assert.equal(legacy.cheatsheetsSeparate,true);
  assert.throws(()=>createStorage({root:f.store,cheatsheetsSeparate:true,cheatsheetsRoot:path.join(external,'absent')}));
});
test('project index generation can be disabled or created without replacing human text', t => {
  const f=fixture(t);
  let r=f.run('config','set-storage','--root',f.store,'--content-root','Notes','--index-enabled','false');
  assert.equal(r.status,0,r.stderr);
  r=f.run('setup','--project-path',f.repo);assert.equal(r.status,0,r.stderr);
  assert.equal(fs.existsSync(path.join(f.store,'Notes/Indexes')),false);
  const index=path.join(f.store,'Notes/Indexes/📕 Projects.md');fs.mkdirSync(path.dirname(index),{recursive:true});fs.writeFileSync(index,'# My index\n\nHuman text\n');
  r=f.run('config','set-storage','--root',f.store,'--content-root','Notes','--index-enabled','true');assert.equal(r.status,0,r.stderr);
  r=f.run('setup','--project-path',f.repo);assert.equal(r.status,0,r.stderr);
  const text=fs.readFileSync(index,'utf8');assert.ok(text.includes('Human text'));assert.ok(text.includes('Notes/Projects/repo/📒 repo'));
});
test('malformed index blocks are rejected before project files are created', t => {
  const f=fixture(t);
  assert.equal(f.run('config','set-storage','--root',f.store).status,0);
  fs.mkdirSync(path.join(f.store,'Indexes'));
  const file=path.join(f.store,'Indexes/📕 Projects.md');
  fs.writeFileSync(file,'Human text\n<!-- NOTEPTION_PROJECT_INDEX:START -->\n');
  const result=f.run('setup','--project-path',f.repo);
  assert.notEqual(result.status,0);
  assert.equal(fs.existsSync(path.join(f.store,'Projects/repo')),false);
  assert.equal(fs.readFileSync(file,'utf8'),'Human text\n<!-- NOTEPTION_PROJECT_INDEX:START -->\n');
});
test('legacy layout options match the desktop normalization contract', async t => {
  const {resolveStorage}=await import('../lib/storage.mjs');const f=fixture(t);
  const cases=JSON.parse(fs.readFileSync(new URL('./fixtures/legacy-layout-cases.json',import.meta.url),'utf8'));
  fs.mkdirSync(path.join(f.store,'Settings'));
  for(const item of cases){
    fs.writeFileSync(path.join(f.store,'Settings/noteption.json'),JSON.stringify(item.layout));
    const actual=resolveStorage({}, {vault:f.store,settingsFolder:'Settings'}, {});
    for(const [key,value] of Object.entries(item.expected)) assert.deepEqual(actual[key],value,`${item.name}: ${key}`);
  }
});

test('shared storage boundary fixtures reject unsafe save requests', async t => {
  const { createStorage } = await import('../lib/storage.mjs');
  const f = fixture(t);
  const external = path.join(f.root, 'external'); fs.mkdirSync(external);
  const cases = JSON.parse(fs.readFileSync(new URL('./fixtures/storage-boundary-cases.json', import.meta.url), 'utf8'));
  for (const item of cases) {
    const input = Object.fromEntries(Object.entries(item.input).map(([key, value]) => [key,
      typeof value === 'string' ? value.replace('$EXTERNAL', external).replace('$ROOT', f.store) : value]));
    if (item.valid) assert.doesNotThrow(() => createStorage({ root: f.store, ...input }), item.name);
    else assert.throws(() => createStorage({ root: f.store, ...input }), item.name);
  }
  assert.deepEqual(fs.readdirSync(f.store), []);
});

test('legacy blank content loads by inference but explicit blank save is rejected', async t => {
  const { createStorage, resolveStorage } = await import('../lib/storage.mjs');
  const f = fixture(t);
  const storage = { version: 1, root: f.store, contentRoot: '', projectsRoot: 'Notes/Projects' };
  assert.equal(resolveStorage({}, { storage }, {}).contentRoot, 'Notes');
  assert.throws(() => resolveStorage({ contentRoot: '' }, { storage }, {}), /문서 기본 폴더/);
  assert.throws(() => createStorage(storage), /문서 기본 폴더/);
});
