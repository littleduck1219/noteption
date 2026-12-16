#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const env = { ...process.env };
const localCargo = path.join(root, '.devtools/cargo');
if (fs.existsSync(path.join(localCargo, 'bin/cargo'))) {
  env.CARGO_HOME = localCargo;
  env.RUSTUP_HOME = path.join(root, '.devtools/rustup');
  env.PATH = `${path.join(localCargo, 'bin')}${path.delimiter}${env.PATH}`;
}
const action = process.argv[2];
if (!((process.platform === 'darwin' && process.arch === 'arm64') ||
      (process.platform === 'linux' && ['x64', 'arm64'].includes(process.arch)))) {
  console.error('Desktop supports Apple Silicon macOS and Linux x64/arm64.'); process.exit(1);
}
if (['dev', 'build', 'test'].includes(action)) {
  const templates = spawnSync(process.execPath, [path.join(root, 'scripts/export-project-templates.mjs')], { stdio: 'inherit' });
  if (templates.status !== 0) process.exit(templates.status ?? 1);
}
const commands = {
  dev: ['npm', ['run', 'tauri', '--', 'dev']],
  build: ['npm', ['run', 'tauri', '--', 'build']],
  test: ['cargo', ['test', '--manifest-path', 'src-tauri/Cargo.toml']],
};
if (!Object.hasOwn(commands, action)) { console.error('Usage: node scripts/desktop.mjs dev|build|test'); process.exit(1); }
const [command, args] = commands[action];
const result = spawnSync(command, args, { cwd: path.join(root, 'desktop'), env, stdio: 'inherit' });
if (result.error) console.error(result.error.message);
process.exit(result.status ?? 1);
