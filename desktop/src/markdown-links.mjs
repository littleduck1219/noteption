export function wikiLinks() {
  return function walk(node) {
    if (!node.children || ['code', 'inlineCode', 'link', 'linkReference'].includes(node.type)) return;
    node.children = node.children.flatMap(child => {
      if (child.type !== 'text') { walk(child); return [child]; }
      const parts = []; let start = 0;
      for (const match of child.value.matchAll(/\[\[([^\]\n]+)\]\]/g)) {
        if (match.index > start) parts.push({ type: 'text', value: child.value.slice(start, match.index) });
        const [target, label] = match[1].split('|');
        parts.push({ type: 'link', url: `wikilink:${encodeURIComponent(target)}`, children: [{ type: 'text', value: label ?? target }] });
        start = match.index + match[0].length;
      }
      if (!parts.length) return [child];
      if (start < child.value.length) parts.push({ type: 'text', value: child.value.slice(start) });
      return parts;
    });
  };
}
export function displayMarkdown(content) {
  return content.replace(/^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/, '');
}
export function noteLinkResult(entries, current, href) {
  let value;
  try { value = decodeURIComponent(href.startsWith('wikilink:') ? href.slice(9) : href).split('#')[0]; }
  catch { return { entry: null, reason: 'missing', count: 0 }; }
  if (!value || /^(?:[a-z][a-z0-9+.-]*:|\/|\\)/i.test(value)) return { entry: null, reason: 'missing', count: 0 };
  const sameScope = entries.filter(e => e.key.kind === current.kind && e.key.projectId === current.projectId);
  const md = value.toLowerCase().endsWith('.md') ? value : `${value}.md`;
  let candidates;
  if (href.startsWith('wikilink:')) {
    candidates = sameScope.filter(e => e.key.relative === md || e.key.relative.endsWith(`/${md}`));
  } else {
    const parts = current.relative.split('/').slice(0, -1);
    for (const part of md.split('/')) {
      if (part === '..') { if (!parts.length) return { entry: null, reason: 'missing', count: 0 }; parts.pop(); }
      else if (part && part !== '.') parts.push(part);
    }
    candidates = sameScope.filter(e => e.key.relative === parts.join('/'));
  }
  return candidates.length === 1 ? { entry: candidates[0], count: 1 } : { entry: null, reason: candidates.length ? 'ambiguous' : 'missing', count: candidates.length };
}

export function resolveNoteLink(entries, current, href) {
  return noteLinkResult(entries, current, href).entry;
}

export function runbookNeedsReview(relative, content) {
  if (!/(?:^|\/)[^/]*runbook\.md$/i.test(relative)) return false;
  return content.includes('<!-- NOTEPTION_RUNBOOK_REVIEW_REQUIRED -->') || content.split(/\r?\n/).some(value => {
    const line = value.trim();
    return line.startsWith('미확인 —') || line.startsWith('Unverified') || line.startsWith('-') && (line.includes(': 미확인') || line.includes(': Unverified') || line.startsWith('- 미확인'));
  });
}
