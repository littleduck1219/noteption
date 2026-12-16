import React, { useEffect, useState } from 'react';
import Button from './Button';
import { Icon } from './Icon';
import type { Entry, DocKey } from './library-types';
type Branch = { folders: Map<string, Branch>; entries: Entry[] };
export default function DocumentTree({ entries, selected, onSelect, searching, scoped = false }: { entries: Entry[]; selected: (key: DocKey) => boolean; onSelect: (entry: Entry) => void; searching: boolean; scoped?: boolean }) {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const selection = entries.find(entry => selected(entry.key));
  useEffect(() => {
    if (!selection) return;
    const parts = selection.key.relative.split('/').slice(0,-1);
    if (!scoped && selection.projectName) parts.unshift(selection.projectName);
    setExpanded(current => { const next = {...current}; let path = ''; for (const part of parts) { path += part + '/'; next[path] = true; } return next; });
  }, [selection?.key.relative, selection?.key.projectId, scoped]);
  const root: Branch = { folders: new Map(), entries: [] };
  for (const entry of entries) {
    let branch = root;
    const parts = entry.key.relative.split('/').slice(0, -1);
    if (!scoped && entry.projectName) parts.unshift(entry.projectName);
    for (const part of parts) {
      if (!branch.folders.has(part)) branch.folders.set(part, { folders: new Map(), entries: [] });
      branch = branch.folders.get(part)!;
    }
    branch.entries.push(entry);
  }
  function render(branch: Branch, prefix: string): React.ReactNode {
    return <>{Array.from(branch.folders).map(([name, child]) => <details key={prefix + name} open={searching || !!expanded[prefix + name + '/']} onToggle={event => { if(searching)return; const value=event.currentTarget.open; const key=prefix+name+'/'; setExpanded(current => current[key] === value ? current : {...current,[key]:value}); }} className="document-folder"><summary><Icon name="chevron" size={12}/><Icon name="folder" size={16}/><span title={name}>{name}</span></summary>{render(child, prefix + name + '/')}</details>)}{branch.entries.map(entry => <Button key={JSON.stringify(entry.key)} className={`note-row ${selected(entry.key) ? 'selected' : ''}`} aria-pressed={selected(entry.key)} title={entry.key.relative} onClick={() => onSelect(entry)}><Icon name="sheet" size={16}/><span className="note-row-title">{entry.title}</span></Button>)}</>;
  }
  return <div className="document-tree">{render(root, '')}</div>;
}
