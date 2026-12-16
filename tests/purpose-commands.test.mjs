import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = file => fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');

test('purpose skills are discoverable and TOML entries point to the same workflows', () => {
  const manifest = read('plugin.yaml');
  for (const name of ['project', 'wiki', 'cheatsheet']) {
    const file = `skills/${name}/SKILL.md`;
    const skill = read(file);
    assert.match(skill, new RegExp(`^---\\nname: ${name}\\ndescription: Use when`, 'm'));
    assert.match(skill, /workspace\.md/);
    const command = read(`commands/${name}.toml`);
    assert.match(command, new RegExp(file.replaceAll('/', '\\/')));
    assert.match(manifest, new RegExp(`  - ${name}\\n`));
  }
  assert.match(read('skills/noteption/SKILL.md'), /name: noteption/);
  assert.match(read('commands/noteption.toml'), /skills\/noteption\/SKILL.md/);
});

test('both plugin formats retain hooks and expose the bundled skills directory', () => {
  const codex = JSON.parse(read('.codex-plugin/plugin.json'));
  const claude = JSON.parse(read('.claude-plugin/plugin.json'));
  assert.equal(codex.name, 'noteption');
  assert.equal(claude.name, codex.name);
  assert.equal(codex.skills, './skills/');
  assert.equal(codex.hooks, claude.hooks);
  assert.ok(fs.existsSync(new URL(`../${codex.hooks}`, import.meta.url)));
  const pkg = JSON.parse(read('package.json'));
  for (const dir of ['skills/', 'commands/', '.codex-plugin/', '.claude-plugin/']) assert.ok(pkg.files.includes(dir));
});

test('skill references resolve inside the packaged skills tree', () => {
  for (const name of ['noteption', 'project', 'wiki', 'cheatsheet']) {
    const base = new URL(`../skills/${name}/SKILL.md`, import.meta.url);
    for (const [, target] of read(`skills/${name}/SKILL.md`).matchAll(/\]\(([^)]+\.md)\)/g)) {
      const resolved = new URL(target, base);
      assert.ok(resolved.href.startsWith(new URL('../skills/', import.meta.url).href));
      assert.ok(fs.existsSync(resolved), `${name}: missing ${target}`);
    }
  }
});

test('always-on hook includes general storage and purpose routing', async () => {
  const { spawnSync } = await import('node:child_process');
  const result = spawnSync(process.execPath, ['hooks/noteption-prompt-submit.js'], {
    encoding: 'utf8', env: { ...process.env, PLUGIN_DATA: '/tmp/noteption-plugin-test' },
  });
  assert.equal(result.status, 0, result.stderr);
  const output = JSON.parse(result.stdout);
  assert.equal(output.hookSpecificOutput.hookEventName, 'UserPromptSubmit');
  assert.match(output.hookSpecificOutput.additionalContext, /ordinary directory/);
  for (const name of ['project', 'wiki', 'cheatsheet']) assert.ok(output.hookSpecificOutput.additionalContext.includes(`\`${name}\``));
});
