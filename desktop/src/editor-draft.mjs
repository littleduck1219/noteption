const key = 'noteption:editor-draft';
const staleKey = `${key}:stale`;
export function loadDraft(storage = globalThis.localStorage) {
  try {
    const value = JSON.parse(storage.getItem(key) ?? 'null');
    const note = value?.note;
    if (value?.version !== 1 || !['wiki', 'cheatsheet'].includes(note?.key?.kind)
      || typeof note.key.relative !== 'string' || !(note.key.projectId === null || typeof note.key.projectId === 'string')
      || typeof note.content !== 'string' || typeof note.path !== 'string' || typeof note.title !== 'string'
      || !(note.token === null || typeof note.token === 'string') || typeof note.contextToken !== 'string'
      || typeof value.content !== 'string' || !Array.isArray(value.ids) || value.ids.some(id => typeof id !== 'string')) return null;
    if (value.links !== null && (!Array.isArray(value.links?.projectIds) || value.links.projectIds.some(id => typeof id !== 'string') || typeof value.links.token !== 'string' || typeof value.links.contextToken !== 'string')) return null;
    return { ...value, stale: storage.getItem(staleKey) === '1' };
  } catch { return null; }
}
export function saveDraft(value, storage = globalThis.localStorage) {
  try {
    storage.setItem(key, JSON.stringify({ version: 1, ...value }));
    storage.removeItem(staleKey);
  } catch (error) {
    // Retain the last backup and mark it incomplete when the latest write fails.
    try { storage.setItem(staleKey, '1'); } catch { /* All writes may be unavailable. */ }
    throw error;
  }
}
export function clearDraft(storage = globalThis.localStorage) {
  storage.removeItem(key);
  storage.removeItem(staleKey);
}

export function preserveDraft(value, storage = globalThis.localStorage) {
  const serialized=JSON.stringify({version:1,...value});
  storage.setItem(`${key}:conflict-backup`,serialized);
  if(storage.getItem(`${key}:conflict-backup`)!==serialized)throw new Error('복구 사본을 확인하지 못했습니다.');
}

export function loadPreservedDraft(storage = globalThis.localStorage) {
  return loadDraft({ getItem: item => item === key ? storage.getItem(`${key}:conflict-backup`) : null });
}
