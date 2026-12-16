export function slugError(value) {
  if (!value) return '프로젝트 ID를 입력하세요.';
  if (/^[-_]/.test(value)) return '하이픈이나 밑줄로 시작할 수 없습니다.';
  if (!/^[a-zA-Z0-9가-힣_-]+$/.test(value)) return '영문·숫자·한글·하이픈·밑줄만 사용할 수 있습니다.';
  return new TextEncoder().encode(value).length > 100 ? '프로젝트 ID는 UTF-8 기준 100바이트 이하여야 합니다.' : '';
}
export const DIFF_WORK_LIMIT = 50000;
const DIFF_DEPTH_LIMIT = 128;
// Exact Myers comparison has fixed work/trace budgets. Large rewrites fall back
// to a linear common-prefix/suffix range, preserving all displayed content.
export function lineDiff(before, after) {
  const a = before === '' ? [] : before.split('\n'), b = after === '' ? [] : after.split('\n');
  if (!a.length || !b.length || before === after) return { before: a.map(text => ({ text, changed: before !== after })), after: b.map(text => ({ text, changed: before !== after })) };
  let work = 0;
  function rangeFallback() {
    let start = 0, tail = 0;
    while (start < a.length && start < b.length && a[start] === b[start]) start++;
    while (tail < a.length - start && tail < b.length - start && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
    return { before: a.map((text, i) => ({ text, changed: i >= start && i < a.length - tail })), after: b.map((text, i) => ({ text, changed: i >= start && i < b.length - tail })), coarse: true, work };
  }
  let frontier = new Map([[1, 0]]); const trace = [];
  for (let d = 0; d <= a.length + b.length; d++) {
    if (d > DIFF_DEPTH_LIMIT) return rangeFallback();
    trace.push(new Map(frontier));
    for (let k = -d; k <= d; k += 2) {
      if (work >= DIFF_WORK_LIMIT) return rangeFallback();
      work++;
      let x = k === -d || (k !== d && (frontier.get(k - 1) ?? -1) < (frontier.get(k + 1) ?? -1)) ? frontier.get(k + 1) ?? 0 : (frontier.get(k - 1) ?? 0) + 1;
      let y = x - k;
      while (x < a.length && y < b.length && a[x] === b[y]) {
        if (work >= DIFF_WORK_LIMIT) return rangeFallback();
        work++; x++; y++;
      }
      frontier.set(k, x);
      if (x >= a.length && y >= b.length) {
        const removed = new Set(), added = new Set();
        for (let depth = d; depth >= 0; depth--) {
          const v = trace[depth], diagonal = x - y;
          const previous = diagonal === -depth || (diagonal !== depth && (v.get(diagonal - 1) ?? -1) < (v.get(diagonal + 1) ?? -1)) ? diagonal + 1 : diagonal - 1;
          const px = v.get(previous) ?? 0, py = px - previous;
          while (x > px && y > py) { x--; y--; }
          if (depth > 0) { if (x === px) added.add(--y); else removed.add(--x); }
        }
        return { before: a.map((text, i) => ({ text, changed: removed.has(i) })), after: b.map((text, i) => ({ text, changed: added.has(i) })), coarse: false, work };
      }
    }
  }
}

// Match complete path ancestors, preferring the most specific configured root.
export function shortenProjectPath(path, project, translate = value => value) {
  const roots = [[project.wikiRoot, '위키'], [project.projectPath, '프로젝트'], [project.storageRoot, '저장소']]
    .filter(([root]) => typeof root === 'string' && root.length > 0)
    .map(([root, label]) => [root.replace(/\/+$/, '') || '/', label])
    .sort((a, b) => b[0].length - a[0].length);
  for (const [root, label] of roots) {
    if (path === root) return translate(label);
    if (path.startsWith(root === '/' ? '/' : `${root}/`)) return `${translate(label)}/${path.slice(root === '/' ? 1 : root.length + 1)}`;
  }
  return path;
}
