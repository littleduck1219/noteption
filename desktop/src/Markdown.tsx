import { t, message as uiMessage } from './i18n.mjs';
import { useLocale } from './Locale';
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ReactMarkdown, { defaultUrlTransform } from 'react-markdown';
import { headingSlug, nextHeadingId, markdownBlocks, markdownBlockKeys, markdownBlockReady, markdownDefinitions, scheduleMarkdownBlocks } from './markdown-preview.mjs';
import remarkGfm from 'remark-gfm';
import { displayMarkdown, wikiLinks } from './markdown-links.mjs';

type LinkState = 'available' | 'missing' | 'ambiguous' | 'unknown';
type Props = { content: string; onLink: (href: string) => void; resolve?: (href: string) => LinkState };
const MarkdownBlock = memo(function MarkdownBlock({ content, definitions, onLink, resolve, headingCounts, reportHeadings, blockKey }: Props & { definitions: string; headingCounts: Record<string, number>; blockKey: string; reportHeadings: (key: string, definitions: string, slugs: string[], counts: Record<string, number>) => void }) {
 useLocale();
  const parsedSlugs = useRef<string[]>([]);
  useEffect(() => { reportHeadings(blockKey, definitions, parsedSlugs.current, headingCounts); });
  const headings = () => (tree: any) => {
    const counts = { ...headingCounts }; parsedSlugs.current = [];
    const text = (node: any): string => node.value ?? node.children?.map(text).join('') ?? '';
    for (const node of tree.children) if (node.type === 'heading') {
      const slug = headingSlug(text(node)); parsedSlugs.current.push(slug);
      node.data = { ...node.data, hProperties: { id: nextHeadingId(counts, slug) } };
    }
  };
  return <ReactMarkdown skipHtml remarkPlugins={[remarkGfm, wikiLinks, headings]}
    urlTransform={url => url.startsWith('wikilink:') ? url : defaultUrlTransform(url)}
    components={{
      a: ({ href, children }) => {
        if (!href || /^https?:|^mailto:/i.test(href)) return <span className="external-reference">{children}{href && <span className="source-url"> {href}</span>}</span>;
        if (href.startsWith('#')) return <a href={href}>{children}</a>;
        const state = resolve?.(href) ?? 'unknown';
        return <button className={`note-link ${state}`} title={state === 'missing' ? t("문서 없음") : state === 'ambiguous' ? t("같은 이름의 문서가 여러 개 있습니다") : state === 'unknown' ? t("문서 확인 전") : undefined} onClick={() => onLink(href)}>{children}{(state === 'missing' || state === 'ambiguous') && <span className="link-state-label"> · {state === 'missing' ? t("문서 없음") : t("여러 문서")}</span>}</button>;
      },
      pre: ({ children }) => <pre tabIndex={0} aria-label={t("코드 블록")}>{children}</pre>,
      table: ({ children }) => <div className="markdown-table-scroll" tabIndex={0} role="region" aria-label={t("표")}><table>{children}</table></div>,
      img: ({ alt }) => <span className="attachment-label">{t("첨부 이미지:")}{alt || t("이미지")}</span>,
    }}>{`${definitions}\n\n${content}`}</ReactMarkdown>;
}, (before, after) => before.blockKey === after.blockKey && before.content === after.content && before.definitions === after.definitions && before.onLink === after.onLink && before.resolve === after.resolve && JSON.stringify(before.headingCounts) === JSON.stringify(after.headingCounts));
function Markdown({ content, onLink, resolve }: Props) {
 useLocale();
  const source = useMemo(() => displayMarkdown(content), [content]);
  const root = useRef<HTMLDivElement>(null);
  const pendingAnchor = useRef<{ source: string; id: string } | null>(null);
  const anchorTarget = useCallback((id: string) => Array.from(root.current?.querySelectorAll<HTMLElement>('[id]') ?? []).find(element => element.id === id), []);
  const queueAnchor = useCallback((hash: string) => {
    if (!root.current || root.current.closest('[inert]')) return;
    let id: string;
    try { id = decodeURIComponent(hash.slice(1)); } catch { return; }
    if (!id || anchorTarget(id)) { pendingAnchor.current = null; return; }
    pendingAnchor.current = { source, id };
  }, [source, anchorTarget]);
  useEffect(() => {
    // A request belongs to the exact displayed source; edits and document changes cancel it.
    pendingAnchor.current = null;
    const onHashChange = () => queueAnchor(window.location.hash);
    window.addEventListener('hashchange', onHashChange);
    return () => { pendingAnchor.current = null; window.removeEventListener('hashchange', onHashChange); };
  }, [queueAnchor]);

  const blocks = useMemo(() => markdownBlocks(source), [source]);
  const blockKeys = useMemo(() => markdownBlockKeys(blocks), [blocks]);
  const definitions = useMemo(() => markdownDefinitions(source), [source]);
  const [progress, setProgress] = useState({ blocks, count: 1 });
  const count = progress.blocks === blocks ? Math.min(progress.count, blocks.length) : 1;
  useEffect(() => {
    return scheduleMarkdownBlocks(blocks.length, count => setProgress({ blocks, count }), undefined, undefined, count);
  }, [blocks]);
  const headingCache = useRef(new Map<string, { slugs: string[]; counts: string }>());
  const [headingRevision, setHeadingRevision] = useState(0);
  const reportHeadings = useCallback((blockKey: string, definitions: string, slugs: string[], counts: Record<string, number>) => {
    const key = JSON.stringify([blockKey, definitions]);
    const prepared = { slugs, counts: JSON.stringify(counts) };
    if (JSON.stringify(headingCache.current.get(key)) === JSON.stringify(prepared)) return;
    headingCache.current.set(key, prepared); setHeadingRevision(value => value + 1);
  }, []);
  useEffect(() => {
    const keys = new Set(blockKeys.map(key => JSON.stringify([key, definitions])));
    for (const key of headingCache.current.keys()) if (!keys.has(key)) headingCache.current.delete(key);
  }, [blockKeys, definitions]);
  const headingCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    return blocks.map((block, index) => {
      const before = { ...counts };
      for (const slug of headingCache.current.get(JSON.stringify([blockKeys[index], definitions]))?.slugs ?? []) nextHeadingId(counts, slug);
      return before;
    });
  }, [blocks, blockKeys, definitions, headingRevision]);
  useEffect(() => {
    const request = pendingAnchor.current;
    if (!request || request.source !== source || root.current?.closest('[inert]')) return;
    const target = anchorTarget(request.id);
    if (!target) return;
    pendingAnchor.current = null;
    target.scrollIntoView({ block: 'start', behavior: 'instant' });
  }, [source, count, headingRevision, anchorTarget]);
  return <div ref={root} onClickCapture={event => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    const anchor = (event.target as Element).closest<HTMLAnchorElement>('a[href^="#"]');
    if (anchor && root.current?.contains(anchor)) queueAnchor(anchor.getAttribute('href') ?? '');
  }} className="markdown-body" aria-busy={count < blocks.length}>{blocks.map((block, index) => <section className="markdown-block" key={blockKeys[index]}>
    {block.raw || definitions.length > 12000 || !markdownBlockReady(index, count, headingCache.current.get(JSON.stringify([blockKeys[index], definitions]))?.counts, headingCounts[index]) ? <pre className="markdown-pending" tabIndex={0} aria-label={block.raw ? t("긴 Markdown 블록 원문") : t("Markdown 미리보기 준비 중")}>{block.content}</pre> : <MarkdownBlock blockKey={blockKeys[index]} content={block.content} definitions={definitions} headingCounts={headingCounts[index]} reportHeadings={reportHeadings} onLink={onLink} resolve={resolve} />}
  </section>)}</div>;
}
export default memo(Markdown);
