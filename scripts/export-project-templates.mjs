import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildProjectWrites, pointerDoc } from '../bin/noteption.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const context = {
  projectRoot: '__WIKI_ROOT__', projectName: '__PROJECT_NAME__', projectSlug: '__SLUG__', projectPath: '__PROJECT_PATH__',
  storage: { projectsRoot: '__PROJECTS_ROOT__', atlas: { enabled: false } },
};
const normalize = value => value.replace(/(created|modified): \d{4}-\d{2}-\d{2} 00:00/g, '$1: __DATE__ 00:00')
  .replaceAll('__PROJECT_PATH__/CODEX.md', '__PROJECT_PATH__/.noteption/CODEX.md')
  .replaceAll('__PROJECT_PATH__/CLAUDE.md', '__PROJECT_PATH__/.noteption/CLAUDE.md')
  .replaceAll('__PROJECT_PATH__/GEMINI.md', '__PROJECT_PATH__/.noteption/GEMINI.md')
  .replaceAll('repo의 `CODEX.md`, `CLAUDE.md`, `GEMINI.md`', 'repo의 `.noteption/CODEX.md`, `.noteption/CLAUDE.md`, `.noteption/GEMINI.md`');
const templates = [...buildProjectWrites(context)].map(([file, content]) => ({
  relative: path.relative(context.projectRoot, file), content: normalize(content),
}));
const pointers = ['Codex', 'Claude', 'Gemini'].map(tool => ({ tool, content: pointerDoc(tool, context.projectName, context.projectRoot).replaceAll('📒 __WIKI_ROOT__','📒 __SLUG__').replaceAll('📗 __WIKI_ROOT__','📗 __SLUG__').replaceAll('📕 __WIKI_ROOT__','📕 __SLUG__') }));
const output = `${JSON.stringify({ templates, pointers }, null, 2)}\n`;
const file = path.join(root, 'desktop/src-tauri/project-templates.json');
if (process.argv.includes('--check')) {
  if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== output) {
    console.error('Desktop templates are stale. Run node scripts/export-project-templates.mjs'); process.exit(1);
  }
} else fs.writeFileSync(file, output);
