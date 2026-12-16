// Each scheduled parse is bounded; indivisible Markdown stays available as raw text.
export function markdownBlocks(content, limit = 12000, lineLimit = 200) {
  const units = []; let start = 0; let fence = null; let list = false; let blank = false;
  let offset = 0;
  for (const line of content.match(/[^\n]*(?:\n|$)/g) ?? []) {
    if (!line) continue;
    const marker = line.match(/^ {0,3}(`{3,}|~{3,})/);
    const listMarker = /^ {0,3}(?:[-+*]|\d+[.)])\s/.test(line);
    const indented = /^\s+\S/.test(line);
    if (!fence && blank && !indented && !listMarker && line.trim()) {
      units.push({ content: content.slice(start, offset), offset: start }); start = offset; list = false;
    } else if (!fence && blank && !list && !indented && line.trim()) {
      units.push({ content: content.slice(start, offset), offset: start }); start = offset;
    }
    if (marker && (!fence || marker[1][0] === fence[0] && marker[1].length >= fence.length)) fence = fence ? null : marker[1];
    if (!fence && listMarker) list = true;
    blank = !fence && !line.trim(); offset += line.length;
  }
  if (start < content.length) units.push({ content: content.slice(start), offset: start });
  const blocks = []; let text = ''; let lines = 0; let position = 0;
  const flush = () => { if (text) blocks.push({ content: text, raw: false, offset: position }); text = ''; lines = 0; };
  for (const unit of units) {
    const count = unit.content.split('\n').length;
    if (unit.content.length > limit || count > lineLimit) { flush(); blocks.push({ ...unit, raw: true }); }
    else { if (text.length + unit.content.length > limit || lines + count > lineLimit) flush(); if (!text) position = unit.offset; text += unit.content; lines += count; }
  }
  flush(); return blocks.length ? blocks : [{ content: '', raw: false, offset: 0 }];
}

// Definitions can occur after their use. Include their invisible source in every parse.
export function markdownDefinitions(content) {
  const definitions = []; let fence = null; let collecting = false; let destination = false;
  for (const line of content.split('\n')) {
    const marker = line.match(/^ {0,3}(`{3,}|~{3,})/);
    if (marker && (!fence || marker[1][0] === fence[0] && marker[1].length >= fence.length)) fence = fence ? null : marker[1];
    if (fence || marker) { collecting = false; continue; }
    if (/^ {0,3}\[[^\]]+\]:/.test(line)) { definitions.push(line); collecting = true; destination = /^ {0,3}\[[^\]]+\]:\s*$/.test(line); }
    else if (collecting && (destination && /^\s+\S/.test(line) || /^\s*["'(]/.test(line))) { definitions.push(line); destination = false; }
    else collecting = false;
  }
  return definitions.join('\n');
}

export function headingSlug(value) {
  return value.toLowerCase().replace(/<[^>]*>/g, '').replace(/[^\p{L}\p{N}_\s-]/gu, '').trim().replace(/\s/g, '-');
}

export function scheduleMarkdownBlocks(count, ready, schedule = callback => setTimeout(callback, 0), cancel = clearTimeout, initial = 1) {
  let stopped = false; let handle;
  let index = initial;
  const next = () => { if (stopped || index >= count) return; ready(++index); if (index < count) handle = schedule(next); };
  if (count > 1) handle = schedule(next);
  return () => { stopped = true; if (handle !== undefined) cancel(handle); };
}

export function nextHeadingId(counts, slug) {
  let count = counts[`\0${slug}`] ?? 0;
  let id = count ? `${slug}-${count}` : slug;
  while (counts[id]) { count += 1; id = `${slug}-${count}`; }
  counts[`\0${slug}`] = count + 1; counts[id] = 1;
  return id;
}

// Content plus duplicate occurrence keeps existing React instances when a block is inserted.
export function markdownBlockKeys(blocks) {
  const occurrences = new Map();
  return blocks.map(block => {
    const occurrence = occurrences.get(block.content) ?? 0;
    occurrences.set(block.content, occurrence + 1);
    return JSON.stringify([block.content, occurrence]);
  });
}

export function markdownBlockReady(index, scheduledCount, preparedCounts, counts) {
  return index < scheduledCount || preparedCounts === JSON.stringify(counts);
}
