import fs from 'node:fs';
import path from 'node:path';

// JSON schema is shared with the desktop app; paths are relative to root.
export function storagePath(root, relative) {
  if (typeof relative !== 'string' || !relative.trim() || path.isAbsolute(relative) || relative.split(/[\\/]/).includes('..')) {
    throw new Error(`Storage path must be relative without traversal: ${relative}`);
  }
  const base = fs.realpathSync(root);
  const target = path.resolve(base, relative);
  if (target === base || !target.startsWith(base + path.sep)) throw new Error(`Storage path escapes root: ${relative}`);
  let existing = target;
  while (!fs.existsSync(existing)) {
    // A dangling symlink must not become a future escape route.
    try { if (fs.lstatSync(existing).isSymbolicLink()) throw new Error(`Dangling storage symlink: ${existing}`); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
    existing = path.dirname(existing);
  }
  if (existing !== target && !fs.statSync(existing).isDirectory()) throw new Error(`Storage ancestor is not a directory: ${existing}`);
  const real = fs.realpathSync(existing);
  if (real !== base && !real.startsWith(base + path.sep)) throw new Error(`Storage symlink escapes root: ${relative}`);
  return target;
}

export function createStorage(args) {
  if (typeof args.root !== 'string' || !args.root.trim()) throw new Error('Missing storage root. Use config set-storage --root <path> or --vault <path>.');
  const root = fs.realpathSync(path.resolve(args.root));
  if (!fs.statSync(root).isDirectory()) throw new Error(`Storage root is not a directory: ${root}`);
  const kind = args.kind || 'directory';
  if (!['directory', 'obsidian'].includes(kind)) throw new Error(`Invalid storage kind: ${kind}`);
  if (typeof args.contentRoot === 'string' && !args.contentRoot.trim()) throw new Error('문서 기본 폴더를 입력하세요');
  const contentRoot = args.contentRoot ?? (args.projectsRoot ? path.dirname(args.projectsRoot) : '.');
  if (contentRoot !== '.') {
    const folder = storagePath(root, contentRoot);
    if (fs.existsSync(folder) && !fs.statSync(folder).isDirectory()) throw new Error('Content root is not a directory.');
  }
  const inside = name => path.posix.join(contentRoot, name);
  const projectsRoot = args.projectsRoot ?? inside('Projects');
  const cheatsheetsSeparate = args.cheatsheetsSeparate ?? (args.cheatsheetsRoot !== undefined && args.cheatsheetsRoot !== inside('Cheatsheets'));
  if (typeof cheatsheetsSeparate !== 'boolean') throw new Error('Cheatsheet separation must be a boolean.');
  let cheatsheetsRoot = cheatsheetsSeparate ? (args.cheatsheetsRoot ?? inside('Cheatsheets')) : inside('Cheatsheets');
  if (path.isAbsolute(cheatsheetsRoot)) {
    cheatsheetsRoot = fs.realpathSync(cheatsheetsRoot);
    if (!fs.statSync(cheatsheetsRoot).isDirectory() || cheatsheetsRoot === root) throw new Error('Separate cheatsheets must use a distinct directory.');
    if (cheatsheetsRoot.startsWith(root + path.sep)) cheatsheetsRoot = path.relative(root, cheatsheetsRoot);
  }
  for (const [field, relative] of [['projectsRoot', projectsRoot], ['cheatsheetsRoot', cheatsheetsRoot]]) {
    if (field === 'cheatsheetsRoot' && path.isAbsolute(relative)) continue;
    const folder = storagePath(root, relative);
    if (fs.existsSync(folder) && !fs.statSync(folder).isDirectory()) throw new Error(`Storage folder is not a directory: ${relative}`);
  }
  const indexEnabled = args.indexEnabled ?? true;
  if (typeof indexEnabled !== 'boolean') throw new Error('Index enabled must be a boolean.');
  const indexPath = args.indexPath ?? inside('Indexes/📕 Projects.md');
  const index = storagePath(root, indexPath);
  if (!indexPath.toLowerCase().endsWith('.md') || fs.existsSync(index) && !fs.statSync(index).isFile()) throw new Error('Index must be a Markdown file.');
  const atlas = args.atlas ?? { enabled: false };
  if (!atlas || typeof atlas !== 'object' || typeof atlas.enabled !== 'boolean') throw new Error('Atlas enabled must be a boolean.');
  let normalizedAtlas = { enabled: false };
  if (atlas.enabled) {
    const property = atlas.property ?? 'Atlas';
    const connector = atlas.projectConnector;
    if (["title", "tags", "type", "created", "modified"].includes(property) || !/^[A-Za-z][A-Za-z0-9_-]*$/.test(property)) throw new Error('Invalid Atlas property name.');
    if (typeof connector !== 'string' || !connector.trim() || /[\n\r/\\\[\]"|]/.test(connector)) throw new Error('Invalid Atlas project connector.');
    const connectorFolder = atlas.connectorFolder;
    if (typeof connectorFolder !== "string" || !connectorFolder.trim()) throw new Error("Atlas connector folder is required.");
    storagePath(root, `${connectorFolder}/${connector}.md`);
    normalizedAtlas = { enabled: true, property, projectConnector: connector, connectorFolder };
  }
  return { version: 1, root, kind, contentRoot, projectsRoot, cheatsheetsSeparate, cheatsheetsRoot, indexEnabled, indexPath, atlas: normalizedAtlas };
}

export function resolveStorage(args, config, env = process.env) {
  if (args.root && args.vault) throw new Error('Use either --root or --vault, not both.');
  if (args.root) return createStorage(args);
  if (!args.vault && !env.NOTEPTION_ROOT && !env.NOTEPTION_VAULT && config.storage) {
    if (config.storage.version !== 1) throw new Error('Unsupported storage config version.');
    const saved = { ...config.storage };
    // Empty contentRoot came from older desktop versions; new requests must reject it.
    if (saved.contentRoot === '') delete saved.contentRoot;
    return createStorage({ ...saved, ...args });
  }
  if (!args.vault && env.NOTEPTION_ROOT) return createStorage({ ...args, root: env.NOTEPTION_ROOT });
  const vault = args.vault || env.NOTEPTION_VAULT || config.vault;
  if (!vault) return createStorage(args);
  // Preserve old installations without silently moving their documents.
  const sameVault = config.vault && path.resolve(vault) === path.resolve(config.vault);
  const folder = sameVault ? config.settingsFolder || 'noteption' : 'noteption';
  const layoutFile = storagePath(vault, `${folder}/noteption.json`);
  let layout = {};
  if (fs.existsSync(layoutFile)) {
    try { layout = JSON.parse(fs.readFileSync(layoutFile, 'utf8')); }
    catch { throw new Error(`Invalid storage layout: ${layoutFile}`); }
    if (!layout || typeof layout !== 'object' || Array.isArray(layout)) throw new Error(`Invalid storage layout: ${layoutFile}`);
  }
  return createStorage({
    root: vault, kind: 'obsidian',
    projectsRoot: layout.projectsRoot ?? 'noteption/Projects',
    cheatsheetsRoot: layout.cheatsheetsRoot ?? 'Cheatsheets',
    atlas: layout.atlas ?? { enabled: false },
    ...Object.fromEntries(Object.entries(args).filter(([key]) => ['kind', 'contentRoot', 'projectsRoot', 'cheatsheetsSeparate', 'cheatsheetsRoot', 'indexEnabled', 'indexPath', 'atlas'].includes(key))),
  });
}
