import { t, message as uiMessage } from './i18n.mjs';
import { useLocale } from './Locale';
import DocumentOutline from './DocumentOutline';
import DocumentTree from './DocumentTree';
import { EmptyState } from './EmptyState';
import { HStack } from '@astryxdesign/core/HStack';
import { VStack } from '@astryxdesign/core/VStack';
import { Heading } from '@astryxdesign/core/Heading';
import { Text } from '@astryxdesign/core/Text';
import Button from './Button';
import { transition } from './motion';
import { Icon } from './Icon';
import React, { useCallback, useEffect, useRef, useState, useDeferredValue, useMemo } from 'react';
import { invoke } from '@tauri-apps/api/core';
import Markdown from './Markdown';
import Drawer from './Drawer';
import Swap from './Swap';
import {saveBeforeLeave} from './save-before-leave.mjs';
import ConnectionMap from './ConnectionMap';
import { clearDraft, saveDraft, preserveDraft, loadPreservedDraft, type EditorDraft } from './editor-draft.mjs';
import { noteLinkResult, runbookNeedsReview } from './markdown-links.mjs';
import { documentLocation } from './library-display.mjs';
import type { Catalog, DocKey, Entry, Links, Note } from './library-types';

type Props = { kind: 'wiki' | 'cheatsheet'; initialProjectId: string; recovery: EditorDraft | null; onDirtyChange: (value: boolean, summary?: string, onDiscard?: () => void,onSave?:()=>Promise<boolean>) => void; requestDiscard: (action: () => void) => void };
const sameIds = (a: string[], b: string[]) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());
export default function Library({ kind, initialProjectId, recovery, onDirtyChange, requestDiscard }: Props) {
 const locale=useLocale();
  const [preserved, setPreserved] = useState<EditorDraft | null>(() => loadPreservedDraft());
  const [focusDrawer, setFocusDrawer] = useState(false);
  const [draftError, setDraftError] = useState('');
  const [listError, setListError] = useState('');
  const [conflict, setConflict] = useState<Note | null>(null);
  const [linkCatalog, setLinkCatalog] = useState<Catalog | null>(null);
  const operation = useRef(0);
  const searchInput = useRef<HTMLInputElement>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [projectId, setProjectId] = useState(initialProjectId);
  const [query, setQuery] = useState('');
  const [note, setNote] = useState<Note | null>(recovery?.note ?? null);
  const [content, setContent] = useState(recovery?.content ?? '');
  const [mode, setMode] = useState<'read' | 'edit' | 'split'>(recovery ? 'edit' : 'read');
  const [links, setLinks] = useState<Links | null>(recovery?.links ?? null);
  const [ids, setIds] = useState<string[]>(recovery?.ids ?? []);
  const [showBusy, setShowBusy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [searching, setSearching] = useState(true);
  const [showSearching,setShowSearching]=useState(false);
  useEffect(()=>{if(!searching){setShowSearching(false);return;}const timer=setTimeout(()=>setShowSearching(true),300);return()=>clearTimeout(timer);},[searching]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState(recovery ? '마지막으로 보관된 편집 사본을 복구했습니다. 마지막 입력과 다를 수 있습니다.' : '');
  const [creating, setCreating] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  useEffect(() => { if (!busy) { setShowBusy(false); return; } const timer = setTimeout(() => setShowBusy(true), 300); return () => clearTimeout(timer); }, [busy]);
  const retryKey = useRef<DocKey | null>(null);
  const request = useRef(0);
  const noteDirty = !!note && (note.token === null || content !== note.content);
  const linksDirty = !!links && !sameIds(ids, links.projectIds);
  const dirty = noteDirty || linksDirty;
  const leaveSaveRef=useRef<()=>Promise<boolean>>(async()=>false);
  const saveForLeave=useCallback(()=>leaveSaveRef.current(),[]);
  const discardPending = useRef(false);
  const draftRef = useRef({ dirty, note, content, links, ids });
  draftRef.current = { dirty, note, content, links, ids };
  const discardDraft = useCallback(() => {
    clearDraft(); discardPending.current = true; draftRef.current = { ...draftRef.current, dirty: false };
  }, []);
  useEffect(() => { onDirtyChange(dirty, [noteDirty ? `문서 ‘${note?.title}’ 편집` : '', linksDirty ? `프로젝트 연결 ${ids.length}개로 변경` : ''].filter(Boolean).join(' 및 '), discardDraft,saveForLeave); }, [dirty, noteDirty, linksDirty, note?.title, ids.length, onDirtyChange, discardDraft, locale]);
  const persistDraft = useCallback(() => {
    const draft = draftRef.current;
    try { if (discardPending.current) { clearDraft(); return; } if (draft.dirty && draft.note) saveDraft({ note: draft.note, content: draft.content, links: draft.links, ids: draft.ids }); else clearDraft(); setDraftError(''); }
    catch { setDraftError('최신 복구 사본을 보관하지 못했습니다. 이전 사본만 남아 있을 수 있습니다. 종료 전에 저장하거나 편집 내용을 복사하세요.'); }
  }, []);
  useEffect(() => { const timer = setTimeout(persistDraft, 350); return () => clearTimeout(timer); }, [dirty, note, content, links, ids, persistDraft]);
  useEffect(() => {
    window.addEventListener('pagehide', persistDraft);
    return () => { window.removeEventListener('pagehide', persistDraft); persistDraft(); ++operation.current; onDirtyChange(false); };
  }, [onDirtyChange, persistDraft]);

  const load = useCallback(async () => {
    const sequence = ++request.current; setSearching(true); setListError('');
    try {
      const data = await invoke<Catalog>('list_documents', { kind, projectId: projectId || null, query });
      if (sequence === request.current) setCatalog(data);
    } catch (e) { if (sequence === request.current) setListError(String(e)); }
    finally { if (sequence === request.current) setSearching(false); }
  }, [kind, projectId, query]);
  useEffect(() => { const timer = setTimeout(() => { void load(); }, 180); return () => { clearTimeout(timer); ++request.current; }; }, [load]);
  function clear() { discardPending.current = false; draftRef.current = { ...draftRef.current, dirty: false }; ++operation.current; setBusy(false); setConflict(null); setLinkCatalog(null); setNote(null); setContent(''); setLinks(null); setIds([]); setError(''); setNotice(''); setCreating(false); }
  async function open(key: DocKey) {
    retryKey.current = key;
    discardPending.current = false; draftRef.current = { ...draftRef.current, dirty: false };
    const seq = ++operation.current;
    setBusy(true); setError(''); setNotice(''); setCreating(false); setConflict(null); setLinkCatalog(null); setNote(null); setContent(''); setLinks(null); setIds([]);
    try {
      const data = await invoke<Note>('open_document', { key });
      if (seq !== operation.current) return;
      setNote(data); setContent(data.content); setMode('read'); setLinks(null); setIds([]);
      if (kind === 'cheatsheet') {
        const relation = await invoke<Links>('read_links', { key });
        if (seq !== operation.current) return;
        setLinks(relation); setIds(relation.projectIds);
      }
    } catch (e) { if (seq === operation.current) setError(String(e)); }
    finally { if (seq === operation.current) setBusy(false); }
  }
  function select(entry: Entry) { requestDiscard(() => { setFocusDrawer(false); void open(entry.key); }); }
  async function create() {
    discardPending.current = false;
    const seq = ++operation.current; setBusy(true); setError(''); setNotice('');
    try {
      const data = await invoke<Note>('create_document', { kind, projectId: projectId || null, title: newTitle });
      if (seq !== operation.current) return;
      setNote(data); setContent(data.content); setMode('edit'); setLinks(null); setIds([]); setCreating(false); setNewTitle('');
    } catch (e) { if (seq === operation.current) setError(String(e)); }
    finally { if (seq === operation.current) setBusy(false); }
  }
  async function save(latest = note):Promise<boolean> {
    if (!latest || busy || !noteDirty) return false;
    const seq = ++operation.current; const submitted = content;
    setBusy(true); setError(''); setNotice('');
    try {
      const data = await invoke<Note>('save_document', { key: latest.key, content: submitted, token: latest.token, contextToken: latest.contextToken });
      if (seq !== operation.current) return false;
      setNote(data); setConflict(null);setNotice(contentRef.current===submitted?'저장했습니다.':'저장했습니다 · 이후 변경 있음');
      if (kind === 'cheatsheet' && latest.token === null) {
        const relation = await invoke<Links>('read_links', { key: data.key });
        if (seq !== operation.current) return false;
        setLinks(relation); setIds(relation.projectIds);
      }
      void load();
      return contentRef.current===submitted;
    } catch (e) {
      if (seq !== operation.current) return false;
      setError(String(e));
      // Read the current file without replacing the user's working copy.
      if (latest.token !== null) {
        try {
          const disk = await invoke<Note>('open_document', { key: latest.key });
          if (seq === operation.current && disk.token !== latest.token) { setConflict(disk); setMode('split'); }
        } catch { /* Keep both the editor and recovery copy when the file cannot be read. */ }
      }
      return false;
    } finally { if (seq === operation.current) setBusy(false); }
  }
  async function saveRelations():Promise<boolean> {
    if (!note || !links || busy) return false;
    const seq = ++operation.current; const submitted = [...ids];
    setBusy(true); setError(''); setNotice('');
    try {
      const data = await invoke<Links>('save_links', { key: note.key, projectIds: submitted, token: links.token, contextToken: links.contextToken });
      if (seq !== operation.current) return false;
      setLinks(data);setNotice('관련 프로젝트를 저장했습니다.'); void load();return true;
    } catch (e) { if (seq === operation.current) setError(String(e));return false; }
    finally { if (seq === operation.current) setBusy(false); }
  }
  async function useLatest() {
    if (!conflict) return;
    const disk = conflict; const seq = operation.current; const copied = content;
    try {
      if(!note)return;
      preserveDraft({note,content:copied,links,ids});
      setPreserved({version:1,note,content:copied,links,ids});
      try{await navigator.clipboard.writeText(copied);}catch{/* Durable verified backup remains available. */}
      if (seq !== operation.current) return;
      if (contentRef.current !== copied) { setError('복사 중 편집 내용이 바뀌었습니다. 다시 시도하세요.'); return; }
      setNote(disk); setContent(disk.content); setConflict(null); setError(''); setNotice('내 편집을 충돌 복구 사본으로 보관하고 최신본을 열었습니다.');
    } catch { setError('복구 사본을 보관하지 못해 편집 내용을 유지합니다. 먼저 문서를 저장하거나 별도 파일로 보관하세요.'); }
  }
  async function follow(href: string) {
    if (!note || busy) return;
    const seq = ++operation.current; const current = note.key;
    setBusy(true); setError('');
    try {
      const all = await invoke<Catalog>('list_documents', { kind, projectId: current.projectId, query: '' });
      if (seq !== operation.current) return;
      setLinkCatalog(all);
      const result = noteLinkResult(all.documents, current, href);
      if (result.entry) { const key = result.entry.key; requestDiscard(() => { void open(key); }); }
      else { setError(result.reason === 'missing' && all.warnings.length ? '일부 문서를 확인하지 못해 연결 대상을 확인할 수 없습니다. 목록 경고를 확인한 뒤 다시 시도하세요.' : result.reason === 'ambiguous' ? `같은 이름의 문서가 ${result.count}개 있습니다. 목록에서 선택하세요.` : '연결할 문서가 없습니다. 경로를 확인하세요.'); if (result.reason === 'ambiguous') setQuery(decodeURIComponent(href.replace(/^wikilink:/, '')).split('#')[0]); }
    } catch (e) { if (seq === operation.current) setError(String(e)); }
    finally { if (seq === operation.current) setBusy(false); }
  }
  useEffect(() => {
    if (!note && !creating) return;
    let active = true; setLinkCatalog(null);
    void invoke<Catalog>('list_documents', { kind, projectId: note?.key.projectId ?? (projectId || null), query: '' }).then(data => { if (active) setLinkCatalog(data); }).catch(() => {});
    return () => { active = false; };
  }, [kind, creating, projectId, note?.key.projectId, note?.key.relative, note?.token]);
  const contentRef = useRef(content); contentRef.current = content;
  const deferredContent = useDeferredValue(content);
  const contentBytes = useMemo(() => new TextEncoder().encode(deferredContent).length.toLocaleString(), [deferredContent]);
  const followRef = useRef(follow); followRef.current = follow;
  const handleLink = useCallback((href: string) => { void followRef.current(href); }, []);
  const resolveLink = useCallback((href: string) => !note || !linkCatalog || linkCatalog.warnings.length ? 'unknown' : noteLinkResult(linkCatalog.documents, note.key, href).reason ?? 'available', [linkCatalog, note?.key.projectId, note?.key.relative]);
  useEffect(() => {
    function keydown(e: KeyboardEvent) {
      if (document.querySelector('[role="alertdialog"], [role="dialog"][aria-modal="true"]')) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') { e.preventDefault(); void save(); }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'f') { e.preventDefault(); searchInput.current?.focus(); }
      if (e.key === 'Escape' && detailsOpen) { e.preventDefault(); setDetailsOpen(false); }
    }
    window.addEventListener('keydown', keydown); return () => window.removeEventListener('keydown', keydown);
  });
  const selected = (key: DocKey) => !!note && JSON.stringify(key) === JSON.stringify(note.key);
  const projectOptions = catalog?.projects ?? [];
  leaveSaveRef.current=()=>saveBeforeLeave({bodyDirty:noteDirty,relationsDirty:linksDirty,saveBody:()=>save(),saveRelations,afterSave:()=>{clearDraft();draftRef.current={...draftRef.current,dirty:false};}});
  const canCreate = !busy && !!catalog && (kind === 'cheatsheet' || projectOptions.some(project => project.id === projectId));
  const startCreating = () => requestDiscard(() => { clear(); setCreating(true); setFocusDrawer(true); setDetailsOpen(true); });
  const emptyList = !searching && !listError && !!catalog && catalog.documents.length === 0;
  return <>
    <main className={`workspace library-workspace ${kind === 'wiki' ? 'wiki-workspace' : ''}`} aria-label={kind === "wiki" ? t("위키 화면") : t("치트시트 화면")}>
      <HStack as="section" className="workspace-heading" hAlign="between" vAlign="center" gap={4}><VStack className="workspace-intro" gap={1}><Heading level={1} className="workspace-title">{kind === 'wiki' ? t("프로젝트 위키") : t("공용 치트시트")}</Heading><Text type="supporting" color="secondary">{kind === 'wiki' ? t("프로젝트의 기록을 읽고 이어서 작성합니다.") : t("업무에 다시 쓰는 공식과 노하우를 모읍니다.")}</Text></VStack><Button className="primary" title={busy?t("현재 작업을 마친 뒤 만들 수 있습니다."):!catalog?t("문서 목록을 불러온 뒤 만들 수 있습니다."):kind === 'wiki' && !canCreate ? t("등록된 프로젝트를 선택하세요") : undefined} aria-label={kind === 'wiki' ? t("새 문서") : t("새 치트시트")} disabled={!canCreate} onClick={startCreating}><Icon name="plus" size={16}/><span className="new-document-label">{kind === 'wiki' ? t("새 문서") : t("새 치트시트")}</span></Button></HStack>
      <HStack className="library-controls" gap={2}><HStack className="search" gap={2}><Icon name="search" size={16}/><input ref={searchInput} aria-label={t("문서 제목과 내용 검색")} placeholder={t("제목·경로·내용 검색")} value={query} onChange={e => setQuery(e.target.value)}/></HStack>{kind === 'wiki' ? <span className="wiki-project-scope" title={t("사이드바의 위키에서 프로젝트를 바꿀 수 있습니다")}>{projectId ? projectOptions.find(project=>project.id===projectId)?.name ?? t("프로젝트 불러오는 중…") : t("전체 문서")}</span> : <select aria-label={t("프로젝트 필터")} value={projectId} onChange={e => { const id = e.target.value; requestDiscard(() => { clear(); setProjectId(id); }); }}><option value="">{t("모든 치트시트")}</option>{projectOptions.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select>}<Button className="icon-button" aria-label={t("문서 목록 새로고침")} disabled={busy} onClick={() => requestDiscard(() => { clear(); void load(); })}><Icon name="refresh" size={18}/></Button></HStack>
      <div className="library-body">
        <div className="note-list" tabIndex={0} aria-label={t("문서 목록")} aria-busy={searching}><HStack className="note-list-count library-index-header" hAlign="between" vAlign="center" gap={2}>{showSearching ? t("검색 중…") : listError ? t("목록을 불러오지 못했습니다") : catalog?t("{0}개 문서", catalog.documents.length):''}{!!catalog?.warnings.length && <Button className="text-button" title={t("목록 경고 보기")} onClick={() => { setFocusDrawer(true); setDetailsOpen(true); }}>{t("경고")}{catalog.warnings.length}{t("개")}</Button>}</HStack>{kind === 'wiki' ? <DocumentTree entries={catalog?.documents ?? []} selected={selected} onSelect={select} searching={!!query} scoped={!!projectId}/> : catalog?.documents.map(entry => <Button key={JSON.stringify(entry.key)} className={`note-row ${selected(entry.key) ? 'selected' : ''}`} aria-pressed={selected(entry.key)} onClick={() => select(entry)}><VStack as="span" className="note-row-identity" gap={1}><span className="note-row-title">{entry.title}</span>{entry.projectName && entry.projectName !== entry.title && <span className="note-row-meta">{entry.projectName}</span>}{!entry.projectName && !!entry.projectIds.length && <span className="note-row-meta">{t("프로젝트")}{entry.projectIds.length}{t("개 연결")}</span>}</VStack>{documentLocation(entry.title, entry.key.relative) && <small>{documentLocation(entry.title, entry.key.relative)}</small>}</Button>)}{listError && <div className="error-message" role="alert" title={uiMessage(listError)}>{t("문서 목록을 불러오지 못했습니다. 다시 시도하세요.")}<Button className="text-button" onClick={() => void load()}>{t("다시 시도")}</Button></div>}{!searching && !listError && catalog && !catalog.documents.length && <div className="note-list-empty">{query ? t("검색 결과가 없습니다.") : t("문서 없음")}</div>}</div>
        <section className={`note-canvas mode-${conflict ? 'split' : mode}`} aria-label={t("문서 읽기와 편집")}>
          {note ? <><div className="note-toolbar"><span className="note-title" title={note.key.relative}>{kind === 'wiki' ? note.key.relative.replace(/\.md$/i, '').split('/').join(' / ') : note.title}</span><div className="note-actions"><Button className="secondary" aria-expanded={detailsOpen} aria-controls="document-details" title={t("문서 상세 (F6으로 이동)")} onClick={() => { setFocusDrawer(true); transition(() => setDetailsOpen(value => !value)); }}><Icon name="link" size={16}/>{kind === "cheatsheet" ? t("관련 프로젝트") : t("문서 정보")}{linksDirty && t(" · 저장 전")}</Button><Button className="primary" title={busy?t("저장 중입니다."):noteDirty ? t("문서 저장 (⌘S)") : t("저장할 문서 변경이 없습니다 (⌘S)")} disabled={busy || !noteDirty} onClick={() => void save()}>{busy ? t("저장 중…") : t("저장")}</Button><div className="tabs"><Button aria-pressed={mode === 'read'} className={mode === 'read' ? 'selected' : ''} onClick={() => transition(() => setMode('read'))}>{t("읽기")}</Button><Button aria-pressed={mode === 'edit'} className={mode === 'edit' ? 'selected' : ''} onClick={() => transition(() => setMode('edit'))}>{t("편집")}</Button><Button aria-pressed={mode === 'split'} className={mode === 'split' ? 'selected' : ''} onClick={() => transition(() => setMode('split'))}>{t("나란히")}</Button></div></div></div><Swap identity={`${mode}:${conflict?.token??''}`} className={`note-content ${mode === 'split' || conflict ? 'split' : ''}`}>{(mode !== 'read' || conflict) && <textarea spellCheck={false} aria-label={t("Markdown 문서 편집")} value={content} onChange={e => { setContent(e.target.value); setNotice(''); }}/>} {(mode !== 'edit' || conflict) && <div className="note-render" tabIndex={0} aria-label={t("문서 본문")} aria-busy={!conflict && deferredContent !== content}>{conflict && <p className="warning">{t("디스크의 최신 내용")}</p>}<Markdown content={conflict?.content ?? deferredContent} onLink={handleLink} resolve={resolveLink}/></div>}</Swap>{kind === 'wiki' && mode === 'read' && !conflict && <DocumentOutline identity={JSON.stringify(note.key)}/>}<div className="note-status"><span className={error || draftError ? 'status-error' : ''} role={error || draftError ? 'alert' : 'status'} title={error || draftError || notice}>{uiMessage(error || draftError || notice) || (conflict ? t("외부 변경됨 · 최신본과 비교하세요") : note.token === null ? t("새 문서 · 저장 전") : dirty ? t("저장 전 변경") : '')}</span>{conflict ? <span className="conflict-actions"><Button className="text-button" disabled={busy} onClick={() => void save(conflict)}>{t("내 편집으로 덮어쓰기")}</Button><Button className="text-button" disabled={busy} onClick={() => void useLatest()} title={t("현재 편집을 검증된 복구 사본으로 보관한 뒤 최신본을 엽니다.")}>{t("최신본 사용")}</Button></span> : <span>{preserved && <Button className="text-button" title={t("최신본으로 바꾸기 전에 보관한 편집 복원")} onClick={() => requestDiscard(() => { discardPending.current = false; ++operation.current; setBusy(false); setNote(preserved.note); setContent(preserved.content); setLinks(preserved.links); setIds(preserved.ids); setConflict(null); setMode('edit'); setNotice('충돌 전 편집 사본을 복원했습니다.'); })}>{t("충돌 전 편집 복원")}</Button>}{contentBytes} bytes</span>}</div></> : busy || creating || error || searching || listError ? null : <EmptyState headingLevel={2} icon={<Icon name="book" size={20}/>} title={emptyList ? query ? t("검색 결과가 없습니다") : projectId ? t("이 프로젝트에 문서가 없습니다") : kind === 'cheatsheet' ? t("첫 치트시트를 만들어 보세요") : t("위키 문서가 없습니다") : t("읽을 문서를 선택하세요")} action={emptyList && (query ? <Button className="secondary" onClick={() => setQuery('')}>{t("검색 지우기")}</Button> : canCreate ? <Button className="primary" onClick={startCreating}>{kind === 'cheatsheet' ? t("새 치트시트") : t("새 문서")}</Button> : kind === 'wiki' && <p>{projectOptions.length ? t("프로젝트를 선택한 뒤 새 문서를 만드세요.") : t("프로젝트 화면에서 프로젝트를 먼저 연결하세요.")}</p>)}/>}
          {!note && (error || draftError || showBusy) && <div className="note-status"><span className={error || draftError ? 'status-error' : ''} role={error || draftError ? 'alert' : 'status'} title={uiMessage(error || draftError)}>{uiMessage(error || draftError) || (showBusy ? t("문서를 불러오는 중…") : '')}</span>{error && retryKey.current && <Button className="text-button" disabled={busy} onClick={() => { if (retryKey.current) void open(retryKey.current); }}>{t("다시 시도")}</Button>}</div>}
        </section>
      </div>
    </main>
    <Drawer open={detailsOpen} onClose={() => setDetailsOpen(false)} id="document-details" label={t("문서 상세와 관련 프로젝트")} focusOnOpen={focusDrawer}>
      <div className="inspector-heading"><Button className="icon-button close-details" aria-label={t("문서 상세 닫기")} onClick={() => setDetailsOpen(false)}><Icon name="close" size={18}/></Button><h2>{creating ? t("새 문서") : kind === 'cheatsheet' ? t("관련 프로젝트") : t("문서 정보")}</h2>{linksDirty && <span className="connection-state draft">{t("연결 저장 전")}</span>}</div>
      <div className="inspector-body" tabIndex={0}>
        {creating && <><label className="field-label" htmlFor="new-note-title">{t("문서 제목")}</label><input id="new-note-title" value={newTitle} readOnly={busy} onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing && newTitle.trim() && !busy) { e.preventDefault(); void create(); } }} placeholder={kind === 'wiki' ? t("예: 배포 절차") : t("예: 루프 엔지니어링 공식")} onChange={e => setNewTitle(e.target.value)}/>{linkCatalog?.documents.filter(entry => entry.title.trim() === newTitle.trim() && (kind !== 'wiki' || entry.key.projectId === projectId)).map(entry => <p className="duplicate-title" key={JSON.stringify(entry.key)}>{t("같은 제목의 문서가 있습니다 ·")}{entry.key.relative} <Button className="text-button" onClick={() => select(entry)}>{t("문서 열기")}</Button></p>)}<p className="field-hint">{t("제목으로 Markdown 파일을 만듭니다. 초안을 연 뒤 저장할 때 파일이 생성됩니다.")}</p></>}
        {note && <><div className="field-label">{t("파일 위치")}</div><div className="root-path">{note.path}</div>{note.token !== null && <Button className="text-button reload-note" disabled={busy} onClick={() => requestDiscard(() => { void open(note.key); })}>{t("파일에서 다시 불러오기")}</Button>}{kind === 'cheatsheet' && <div className="section-divider"/>}{kind === 'cheatsheet' ? <>{!note.token ? <p className="warning">{t("문서를 먼저 저장하면 프로젝트를 연결할 수 있습니다.")}</p> : !links ? <p className="warning">{t("연결 정보를 불러오지 못했습니다. 파일을 다시 불러와 확인하세요.")}</p> : <><ConnectionMap compact hideHeading title={t("관련 프로젝트")} source={note.title} disabled={busy} nodes={[
  ...projectOptions.map(p => ({ id: p.id, title: p.name, state: ids.includes(p.id) ? links.projectIds.includes(p.id) ? 'connected' as const : 'adding' as const : links.projectIds.includes(p.id) ? 'removing' as const : 'disconnected' as const, connected: ids.includes(p.id), toggle: true, saved: links.projectIds.includes(p.id), onClick: () => { setIds(current => current.includes(p.id) ? current.filter(id => id !== p.id) : [...current, p.id]); setNotice(''); } })),
  ...ids.filter(id => !projectOptions.some(p => p.id === id)).map(id => ({ id, title: t("등록되지 않은 프로젝트"), detail: id, state: 'missing' as const, connected: true, toggle: true, saved: links.projectIds.includes(id), onClick: () => { setIds(current => current.filter(value => value !== id)); setNotice(''); } }))
]}/>{!projectOptions.length && <p className="field-hint">{t("프로젝트 화면에서 프로젝트를 먼저 연결하세요.")}</p>}</>}</> : runbookNeedsReview(note.key.relative, note.content) ? <p className="warning">{t("Runbook 검토 필요 · 미확인 항목을 실제 근거로 채우세요.")}</p> : null}</>}
        {catalog?.warnings.map((message, i) => <p className="warning" key={i}>{uiMessage(message)}</p>)}
        
      </div>{(creating || kind === 'cheatsheet') && <div className="inspector-footer">{(error || draftError) && <div className="error-message" role="alert">{uiMessage(error || draftError)}</div>}{creating ? <Button className="primary save-button" disabled={busy || !newTitle.trim()} title={busy?t("초안을 준비하고 있습니다."):t("문서 제목을 입력하세요.")} onClick={() => void create()}>{t("편집 초안 열기")}<Icon name="arrow" size={16}/></Button> : <Button className="primary save-button" title={linksDirty ? t("프로젝트 연결 변경 저장") : t("저장할 연결 변경이 없습니다")} disabled={busy || !links || !linksDirty} onClick={() => void saveRelations()}>{busy ? t("처리 중…") : linksDirty ? t("관련 프로젝트 저장") : t("연결 변경 없음")}</Button>}</div>}
    </Drawer>
  </>;
}
