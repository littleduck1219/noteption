import { t, message as uiMessage } from './i18n.mjs';
import { useLocale, LocaleSetting, LocaleBridge } from './Locale';
import Button from './Button';
import WikiProjectPicker from './WikiProjectPicker';
import { HStack } from '@astryxdesign/core/HStack';
import { VStack } from '@astryxdesign/core/VStack';
import { Heading } from '@astryxdesign/core/Heading';
import { Text } from '@astryxdesign/core/Text';
import ThemeSwitcher, { ThemeStartup } from './ThemeSwitcher';
import { useNavIndicator } from './useNavIndicator';
import HairlineHub from './HairlineHub';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import Projects from './Projects';
import { Icon } from './Icon';
import ConnectionMap, { type ConnectionNode, type ConnectionState } from './ConnectionMap';
import { transition, transitionNavigation } from './motion';
import Library from './Library';
import { loadDraft, clearDraft } from './editor-draft.mjs';
import Drawer from './Drawer';
import Dialog from './Dialog';
import Swap from './Swap';
import { getVersion } from '@tauri-apps/api/app';
import {changeContentRoot,layoutErrors,nestPaths,layoutState} from './storage-layout.mjs';
import {nextRegion} from './focus-regions.mjs';
import { listen } from '@tauri-apps/api/event';

type Atlas = { enabled: boolean; property?: string; projectConnector?: string; connectorFolder?: string };
type Storage = { version: number; root: string; kind: string; projectsRoot: string; cheatsheetsRoot: string; contentRoot: string; indexEnabled: boolean; indexPath: string; cheatsheetsSeparate: boolean; atlas: Atlas };
type Candidate = { path: string; name: string; available: boolean; source: string };
type Connection = { candidates: Candidate[]; warnings: string[]; storage: Storage | null; configToken: string; error: string | null };


export default function App() {
 useLocale();
  const [recovery, setRecovery] = useState(() => loadDraft());
  const [view, setView] = useState<'projects' | 'settings' | 'wiki' | 'cheatsheet'>(recovery?.note.key.kind === 'wiki' ? 'wiki' : recovery?.note.key.kind === 'cheatsheet' ? 'cheatsheet' : 'projects');
  const { navRef, indicatorRef } = useNavIndicator(view);
  const [navCompact, setNavCompact] = useState(() => { try { return localStorage.getItem('noteption.navCompact') === 'true'; } catch { return false; } });
  function toggleNavigation() { const next=!navCompact; try{localStorage.setItem('noteption.navCompact',String(next));}catch{} transitionNavigation(()=>setNavCompact(next)); }
  const [libraryProject, setLibraryProject] = useState(recovery?.note.key.projectId ?? '');
  const [dirtySummary,setDirtySummary] = useState('편집한 문서와 프로젝트 연결');
  const operation=useRef(false);
  const [editorDirty, setEditorDirty] = useState(false);
  const [pendingAction, setPendingAction] = useState<(() => void) | null>(null);
  const [guardError, setGuardError] = useState('');
  const [guardDetail,setGuardDetail]=useState('');
  const guardRequest=useRef(0);
  const saveEditor=useRef<(()=>Promise<boolean>)|undefined>(undefined);
  const [savingLeave,setSavingLeave]=useState(false);
  const [leaveError,setLeaveError]=useState('');
  const discardEditor=useRef<(()=>void)|undefined>(undefined);
  const focusBeforeDialog = useRef<HTMLElement | null>(null);
  const onDirtyChange = useCallback((dirty: boolean,summary?:string,onDiscard?:()=>void,onSave?:()=>Promise<boolean>) => {
    saveEditor.current=onSave;
    discardEditor.current=onDiscard;
    if(summary)setDirtySummary(summary);
    setEditorDirty(dirty);
    const ticket=++guardRequest.current;
    void invoke('set_editor_dirty', { dirty }).then(()=>{if(ticket===guardRequest.current)setGuardError('');}).catch(e=>{if(ticket===guardRequest.current){setGuardError('창을 닫을 때 저장 확인을 하지 못할 수 있습니다. 닫기 전에 저장하세요.');setGuardDetail(String(e));}});
  }, []);
  const requestDiscard = useCallback((action: () => void) => {
    if (editorDirty) {setLeaveError(''); focusBeforeDialog.current = document.activeElement as HTMLElement; transition(() => setPendingAction(() => action)); }
    else action();
  }, [editorDirty]);
  function navigate(next: typeof view, projectId = '') {
    if (next === view && projectId === libraryProject) return;
    requestDiscard(() => transition(() => { setRecovery(null); setDetailsOpen(false); setLibraryProject(projectId); setView(next); }));
  }
  useEffect(() => {
    let active = true; let unlisten: (() => void) | undefined;
    void listen('request-editor-close', () => {
      focusBeforeDialog.current = document.activeElement as HTMLElement;
      setPendingAction(() => () => { try { clearDraft(); } catch { setGuardError('복구 사본을 지우지 못했습니다. 다음 실행 때 이 편집이 다시 복구될 수 있습니다.'); return; } void invoke('discard_and_quit').catch(e => {setGuardError('앱을 종료하지 못했습니다. 편집 내용을 저장한 뒤 다시 시도하세요.');setGuardDetail(String(e));}); });
    }).then(fn => { if (active) unlisten = fn; else fn(); }).catch(e=>{setGuardError('창을 닫을 때 저장 확인을 하지 못할 수 있습니다. 닫기 전에 저장하세요.');setGuardDetail(String(e));});
    return () => { active = false; unlisten?.(); };
  }, []);
  const request = useRef(0);
  const [version,setVersion] = useState('');
  useEffect(()=>{void getVersion().then(setVersion).catch(()=>{});},[]);
  const [layout,setLayout] = useState<{paths:Record<string,string>;values:Record<string,string>}|null>(null);
  const [connection, setConnection] = useState<Connection | null>(null);
  const [draft, setDraft] = useState<Storage | null>(null);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [focusField, setFocusField] = useState('');
  useEffect(() => { if (detailsOpen && focusField) { const field = document.getElementById(focusField); field?.scrollIntoView({ block: 'center' }); field?.focus(); } }, [detailsOpen, focusField]);
  function showDetails(field = '') { setDetailsOpen(false); setFocusField(field); requestAnimationFrame(() => { const element = document.getElementById(field); element?.scrollIntoView({block:'center'}); element?.focus(); }); }
  const [manual, setManual] = useState<Candidate[]>([]);

  async function load() {
    const seq=++request.current;
    setBusy(true); setError(''); setNotice('');
    try {
      const data = await invoke<Connection>('load_connection');
      if(seq!==request.current)return;
      setConnection(data); setDraft(data.storage); setManual([]);
      if (data.error) setError(data.error);
    } catch (e) { if(seq===request.current)setError(String(e)); }
    finally { if(seq===request.current)setBusy(false); }
  }
  useEffect(() => { void load(); }, []);

  async function choose(candidate?: Candidate) {
    if(operation.current)return;operation.current=true;
    const seq=++request.current;
    setBusy(true); setError(''); setNotice('');
    try {
      const item = candidate ?? await invoke<Candidate | null>('choose_folder');
      if (!item) return;
      const storage = await invoke<Storage>('inspect_storage', { root: item.path });
      if(seq!==request.current)return;
      setDraft(storage);
      if (!candidate) setManual(items => [...items.filter(c => c.path !== item.path), item]);
    } catch (e) { if(seq===request.current)setError(String(e)); }
    finally { operation.current=false;if(seq===request.current)setBusy(false); }
  }
  function setContentRoot(base:string) {
    if(draft)setDraft(changeContentRoot(draft,base));
    setNotice('');
  }
  async function chooseContentRoot() {
    if (!draft) return;
    if(operation.current)return;operation.current=true;
    setBusy(true); setError('');
    try {
      const item = await invoke<Candidate | null>('choose_folder');
      if (!item) return;
      if (item.path === draft.root || item.path.startsWith(draft.root + '/')) setContentRoot(item.path === draft.root ? '.' : item.path.slice(draft.root.length + 1));
      else setDraft(await invoke<Storage>('inspect_storage', { root: item.path }));
      setNotice('');
    } catch (e) { setError(String(e)); } finally { operation.current=false;setBusy(false); }
  }
  async function chooseCheatsheetRoot() {
    if(operation.current)return;operation.current=true;
    setBusy(true); setError('');
    try {
      const item = await invoke<Candidate | null>('choose_folder');
      if (item) { setDraft(current => current ? { ...current, cheatsheetsSeparate: true, cheatsheetsRoot: item.path } : current); setNotice(''); }
    } catch (e) { setError(String(e)); } finally { operation.current=false;setBusy(false); }
  }
  async function save() {
    if (!draft || !connection) return;
    if(Object.keys(layoutErrors(draft)).length){setError(Object.values(layoutErrors(draft))[0]);document.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();return;}
    if(operation.current)return;operation.current=true;
    setBusy(true); setError(''); setNotice('');
    try {
      const saved = await invoke<{ storage: Storage; configToken: string }>('save_connection', { storage: draft, configToken: connection.configToken });
      setDraft(saved.storage); setConnection({ ...connection, storage: saved.storage, configToken: saved.configToken });
      setNotice('연결 설정을 저장했습니다.');
    } catch (e) { setError(String(e)); }
    finally { operation.current=false;setBusy(false); }
  }
  const candidates = [...(connection?.candidates ?? []), ...manual].filter((c, i, all) => all.findIndex(x => x.path === c.path) === i);
  const visible = candidates.filter(c => (filter !== 'available' || c.available) && `${c.name} ${c.path}`.toLowerCase().includes(query.toLowerCase()));
  const dirty = JSON.stringify(draft) !== JSON.stringify(connection?.storage ?? null);
  function update<K extends keyof Storage>(key: K, value: Storage[K]) { if (draft) { setDraft({ ...draft, [key]: value }); setNotice(''); } }
  function atlas(value: Partial<Atlas>) { if (draft) update('atlas', { ...draft.atlas, ...value }); }

  const fieldErrors=layoutErrors(draft);
  const signature=JSON.stringify(draft);
  const paths:Record<string,string>=draft?{content:`${draft.root}/${draft.contentRoot}`,projects:`${draft.root}/${draft.projectsRoot}`,cheatsheets:draft.cheatsheetsRoot.startsWith('/')?draft.cheatsheetsRoot:`${draft.root}/${draft.cheatsheetsRoot}`,index:`${draft.root}/${draft.indexPath}`} : {};
  const canInspect=!!draft&&!Object.keys(fieldErrors).length;
  useEffect(()=>{
    let current=true;
    if(canInspect) void invoke<Record<string,string>>('inspect_layout',{storage:draft}).then(values=>{if(current)setLayout({paths,values});}).catch(()=>{if(current)setLayout({paths,values:{content:'unavailable',projects:'unavailable',cheatsheets:'unavailable',index:'unavailable'}});});
    return ()=>{current=false;};
  },[signature]);
  const fields:Record<string,string>={content:'contentRoot',projects:'projectsRoot',cheatsheets:'cheatsheetsRoot',index:'indexPath'};
  const state=(key:string,changed:boolean):ConnectionState=>layoutState({invalid:!!fieldErrors[fields[key]],changed,current:paths[key],previous:layout?.paths[key],availability:layout?.values[key],pending:canInspect});
  const rootChanged=connection?.storage?.root!==draft?.root;
  const nodes:ConnectionNode[]=draft?[
    {id:'content',title:t("문서 기본 폴더"),detail:draft.contentRoot,state:state('content',rootChanged||connection?.storage?.contentRoot!==draft.contentRoot),onClick:()=>showDetails('content-root')},
    {id:'projects',title:t("프로젝트 위키"),detail:draft.projectsRoot,state:state('projects',rootChanged||connection?.storage?.projectsRoot!==draft.projectsRoot),onClick:()=>showDetails('projects')},
    {id:'cheatsheets',title:t("공용 치트시트"),detail:draft.cheatsheetsRoot,state:state('cheatsheets',rootChanged||connection?.storage?.cheatsheetsRoot!==draft.cheatsheetsRoot),onClick:()=>showDetails('cheatsheets')},
    {id:'index',title:t("프로젝트 인덱스"),detail:draft.indexPath,state:fieldErrors.indexPath?'invalid':!draft.indexEnabled?(connection?.storage?.indexEnabled?'removing':'disconnected'):state('index',rootChanged||connection?.storage?.indexEnabled!==draft.indexEnabled||connection?.storage?.indexPath!==draft.indexPath),onClick:()=>showDetails('project-index')}
  ]:[];
  const rootNodes=nestPaths(nodes,draft?.root??'');
  useEffect(()=>{const handler=(e:KeyboardEvent)=>{
    if(e.defaultPrevented||document.querySelector('[role="dialog"][aria-modal="true"]'))return;
    if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='f'){const input=document.querySelector<HTMLInputElement>('.screen .search input,.library-controls input');if(input){e.preventDefault();input.focus();}}
    if(e.key==='F6'){e.preventDefault();const targets=Array.from(document.querySelectorAll<HTMLElement>('.screen .project-collection,.screen .note-list,.screen .note-render,.screen .note-content>textarea,.screen .file-list,.screen .preview-columns>div,.screen .settings-workspace,.screen aside:not([inert])')).filter(el=>!el.closest('[inert]'));nextRegion(targets,document.activeElement,e.shiftKey)?.focus();}
  };window.addEventListener('keydown',handler);return()=>window.removeEventListener('keydown',handler);},[]);
  return <div className={`app-shell has-native-toolbar ${navCompact?'nav-compact':''} ${guardError?'has-guard-error':''}`}>
    <LocaleBridge/>
    <ThemeStartup/>
    <HStack as="header" className="app-toolbar" gap={2} vAlign="center" data-tauri-drag-region="deep" aria-label={t("제목 표시줄")}><Button className="nav-collapse icon-button" data-tauri-drag-region="false" aria-label={navCompact?t("탐색 메뉴 펼치기"):t("탐색 메뉴 접기")} title={navCompact?t("이름 표시"):t("아이콘만 표시")} aria-expanded={!navCompact} onClick={toggleNavigation}><Icon name={navCompact?'panel-open':'panel-close'}/></Button><Text className="app-toolbar-name" type="supporting" color="secondary">noteption</Text></HStack>
    <header className="app-topbar" aria-label={t("작업 공간 탐색")}>
      <HStack className="brand" gap={1.5} vAlign="center"><span className="brand-mark"><img className="brand-symbol" src="/brand/noteption-mark.png" alt="" width={24} height={24}/></span><Text type="large" weight="semibold">noteption</Text></HStack>


      <nav ref={navRef} aria-label={t("주 메뉴")}>
        <span ref={indicatorRef} className="nav-indicator" aria-hidden="true"/>
        <Button className={`nav-item ${view === 'projects' ? 'active' : ''}`} aria-label={t("프로젝트")} title={t("프로젝트")} aria-current={view === 'projects' ? 'page' : undefined} onClick={() => navigate('projects')}><Icon name="grid"/><span className="nav-label">{t("프로젝트")}</span></Button>
        <WikiProjectPicker active={view==='wiki'} selectedId={libraryProject} onSelect={id=>navigate('wiki',id)}/>
        <Button className={`nav-item ${view === 'cheatsheet' ? 'active' : ''}`} aria-label={t("공용 치트시트")} title={t("공용 치트시트")} aria-current={view === 'cheatsheet' ? 'page' : undefined} onClick={() => navigate('cheatsheet')}><Icon name="sheet"/><span className="nav-label">{t("공용 치트시트")}</span></Button>
      </nav>
      <div className="sidebar-footer"><Button className={`nav-item ${view==='settings'?'active':''}`} aria-label={t("설정")} title={t("설정")} aria-current={view==='settings'?'page':undefined} onClick={()=>navigate('settings')}><Icon name="settings"/><span className="nav-label">{t("설정")}</span></Button>{version&&<span className="version">v{version}</span>}</div>
    </header>

    {guardError && <div className="app-guard-error" role="alert" title={uiMessage(guardDetail)}><span>{uiMessage(guardError)}</span><Button aria-label={t("알림 닫기")} className="icon-button" onClick={()=>setGuardError('')}><Icon name="close" size={18}/></Button></div>}
    <Swap identity={view} className={`screen screen-${view}`}>
    {view === 'projects' ? <Projects storageRoot={connection?.storage?.root ?? null} onSettings={() => navigate('settings')} onWiki={id => navigate('wiki', id)} onCheatsheets={id => navigate('cheatsheet', id)}/> : view === 'wiki' || view === 'cheatsheet' ? <Library key={`${view}:${libraryProject}`} kind={view} initialProjectId={libraryProject} recovery={recovery} onDirtyChange={onDirtyChange} requestDiscard={requestDiscard}/> : <>
    <main className="workspace settings-workspace" aria-label={t("설정")} tabIndex={0}>
      <HStack as="section" className="workspace-heading" hAlign="between" vAlign="center" gap={4}>
        <VStack className="workspace-title" gap={1}><Heading level={1}>{t("설정")}</Heading><Text as="p" type="supporting" color="secondary">{t("모양, 언어와 저장소를 관리합니다.")}</Text></VStack>
      </HStack>
      <section className="settings-appearance" aria-label={t("모양")}><Heading level={2}>{t("모양")}</Heading><div className="settings-theme-row"><Text weight="semibold">{t("테마")}</Text><ThemeSwitcher showLabels/></div><LocaleSetting/></section>
      <section className="storage-settings-form" aria-label={t("저장소 설정")}>
      <HStack className="settings-storage-heading" hAlign="between" vAlign="center" gap={3}><Heading level={2}>{t("저장소")}</Heading><Button className="secondary" aria-expanded={detailsOpen} aria-controls="storage-details" onClick={() => transition(() => setDetailsOpen(value => !value))}><Icon name="grid" size={16}/>{t("연결 구성 보기")}</Button></HStack>
      <VStack className="storage-location-setting" gap={2}><Text className="field-label">{t("저장소 위치")}</Text><HStack className="storage-root-row" gap={2} vAlign="center"><HStack className="root-path" gap={2} vAlign="center"><Icon name="folder" size={16}/><Text className="storage-root-value">{draft?.root ?? t("저장소를 먼저 선택하세요.")}</Text></HStack><Button className="secondary storage-choose" onClick={() => void choose()} disabled={busy}><Icon name="folder" size={16}/>{t("저장소 선택")}</Button></HStack></VStack>
      <div className="storage-settings-fields" tabIndex={0}>
        {!draft ? <div className="inspector-placeholder"><Icon name="link" size={32}/><p>{t("저장소를 선택하면")}<br/>{t("연결 설정이 여기에 표시됩니다.")}</p></div> : <>
          <span className="field-label">{t("저장소 유형")}</span><div className="segmented" id="kind" role="group" aria-label={t("저장소 유형")}><Button type="button" disabled={busy} aria-pressed={draft.kind === 'directory'} className={draft.kind === 'directory' ? 'selected' : ''} onClick={() => update('kind', 'directory')}>{t("일반 폴더")}</Button><Button type="button" disabled={busy} aria-pressed={draft.kind === 'obsidian'} className={draft.kind === 'obsidian' ? 'selected' : ''} onClick={() => update('kind', 'obsidian')}>{t("Obsidian 볼트")}</Button></div>
          <div className="section-divider"/><h3>{t("문서 저장 위치")}</h3><p className="field-hint">{t("상대 경로의 기준은 위 저장소입니다.")}</p>
          <label className="field-label" htmlFor="content-root">{t("문서 기본 폴더")}</label><div className="field-action-row"><input id="content-root" aria-invalid={!!fieldErrors.contentRoot} aria-describedby={fieldErrors.contentRoot?'content-root-error':undefined} disabled={busy} value={draft.contentRoot} onChange={e => setContentRoot(e.target.value)}/><Button className="secondary" disabled={busy} onClick={() => void chooseContentRoot()}>{t("기본 폴더 선택")}</Button></div>{fieldErrors.contentRoot && <p id="content-root-error" className="field-error">{uiMessage(fieldErrors.contentRoot)}</p>}
          <p className="field-hint">{draft.root}{draft.contentRoot === '.' ? '' : '/' + draft.contentRoot}</p>
          <label className="field-label" htmlFor="projects">{t("프로젝트 위키 위치")}</label><input id="projects" aria-invalid={!!fieldErrors.projectsRoot} aria-describedby={fieldErrors.projectsRoot?'projects-error':undefined} disabled={busy} value={draft.projectsRoot} onChange={e => update('projectsRoot', e.target.value)}/>{fieldErrors.projectsRoot && <p id="projects-error" className="field-error">{uiMessage(fieldErrors.projectsRoot)}</p>}
          <div className="section-divider"/><label className="toggle-row"><span><strong>{t("프로젝트 목록 인덱스 생성")}</strong><small>{t("프로젝트 연결 시 목록을 생성·갱신합니다. 끄면 기존 파일은 그대로 둡니다.")}</small></span><input type="checkbox" disabled={busy} checked={draft.indexEnabled} onChange={e => update('indexEnabled', e.target.checked)}/></label>
          <><label className="field-label" htmlFor="project-index">{t("인덱스 문서 위치")}</label><input id="project-index" aria-invalid={!!fieldErrors.indexPath} aria-describedby={fieldErrors.indexPath?'project-index-error':undefined} disabled={busy} value={draft.indexPath} onChange={e => update('indexPath', e.target.value)}/>{fieldErrors.indexPath && <p id="project-index-error" className="field-error">{uiMessage(fieldErrors.indexPath)}</p>}</>
          <div className="section-divider"/><label className="toggle-row"><span><strong>{t("치트시트 저장 위치 분리")}</strong><small>{t("끄면 문서 기본 폴더 안에서 Projects와 나란히 저장합니다.")}</small></span><input type="checkbox" disabled={busy} checked={draft.cheatsheetsSeparate} onChange={e => {
            const separate = e.target.checked;
            setDraft({ ...draft, cheatsheetsSeparate: separate, cheatsheetsRoot: separate ? draft.cheatsheetsRoot : (draft.contentRoot === '.' ? 'Cheatsheets' : draft.contentRoot + '/Cheatsheets') }); setNotice('');
          }}/></label>
          <label className="field-label" htmlFor="cheatsheets">{t("공용 치트시트 위치")}</label><input id="cheatsheets" aria-invalid={!!fieldErrors.cheatsheetsRoot} aria-describedby={fieldErrors.cheatsheetsRoot?'cheatsheets-error':undefined} disabled={busy || !draft.cheatsheetsSeparate} value={draft.cheatsheetsRoot} onChange={e => update('cheatsheetsRoot', e.target.value)}/>{fieldErrors.cheatsheetsRoot && <p id="cheatsheets-error" className="field-error">{uiMessage(fieldErrors.cheatsheetsRoot)}</p>}
          {draft.cheatsheetsSeparate && <Button className="secondary" disabled={busy} onClick={() => void chooseCheatsheetRoot()}>{t("별도 치트시트 폴더 선택")}</Button>}
          <div className="section-divider"/><label className="toggle-row"><span><strong>{t("상위 인덱스에 프로젝트 등록 (Atlas)")}</strong></span><input type="checkbox" disabled={busy} checked={draft.atlas.enabled} onChange={e => atlas({ enabled: e.target.checked })}/></label>
          {draft.atlas.enabled && <div className="atlas-fields"><label className="field-label" htmlFor="property">{t("분류 속성 이름")}</label><input id="property" disabled={busy} value={draft.atlas.property ?? 'Atlas'} onChange={e => atlas({ property: e.target.value })}/><label className="field-label" htmlFor="connector">{t("상위 인덱스 문서명")}</label><input id="connector" disabled={busy} placeholder={t("예: Project Wiki")} value={draft.atlas.projectConnector ?? ''} onChange={e => atlas({ projectConnector: e.target.value })}/><label className="field-label" htmlFor="index-folder">{t("인덱스 폴더")}</label><input id="index-folder" disabled={busy} placeholder={t("예: Indexes")} value={draft.atlas.connectorFolder ?? ''} onChange={e => atlas({ connectorFolder: e.target.value })}/></div>}
          <div className="save-preview"><p>{t("저장해도 기존 문서는 이동하지 않습니다.")}</p></div>
        </>}
        {connection?.warnings.map((warning, i) => <p className="warning" key={i}>{uiMessage(warning)}</p>)}


      </div>
      <div className="storage-settings-footer">{error && <div role="alert" className="error-message">{uiMessage(error)}</div>}{notice && <div role="status" className="success-message">{uiMessage(notice)}</div>}<Button className="primary save-button" onClick={() => void save()} disabled={busy || !draft || !dirty || !!connection?.error || !connection || Object.keys(fieldErrors).length>0} title={connection?.error ?? Object.values(fieldErrors)[0] ?? (!dirty?t("변경 사항이 없습니다."):undefined)}>{busy ? t("확인 중…") : dirty ? t("연결 설정 저장") : draft ? t("변경 없음") : t("저장소를 선택하세요")}<Icon name={dirty ? 'arrow' : 'check'} size={16}/></Button></div>
      </section>
      <details className="storage-discovery"><summary>{t("다른 저장소 선택")}</summary>
      <HStack as="section" className="storage-discovery-heading" hAlign="between" vAlign="center" gap={3}><Heading level={2}>{t("사용 가능한 저장소")}</Heading><Text type="supporting" color="secondary">{t("Obsidian 자동 감지와 직접 선택")}</Text></HStack>
      <div className="toolbar"><div className="search"><Icon name="search" size={16}/><input aria-label={t("저장소 검색")} placeholder={t("이름 또는 경로로 검색")} value={query} onChange={e => setQuery(e.target.value)}/>{query && <Button className="clear" onClick={() => setQuery('')} aria-label={t("검색 지우기")}><Icon name="close"/></Button>}</div><Button className="icon-button" onClick={() => void load()} disabled={busy} title={t("목록과 저장된 설정 새로고침")} aria-label={t("목록과 설정 새로고침")}><Icon name="refresh" size={18}/></Button></div>
      <div className="list-heading"><div className="tabs"><Button aria-pressed={filter === 'all'} className={filter === 'all' ? 'selected' : ''} onClick={() => setFilter('all')}>{t("전체")}<span>{candidates.length}</span></Button><Button aria-pressed={filter === 'available'} className={filter === 'available' ? 'selected' : ''} onClick={() => setFilter('available')}>{t("사용 가능")}<span>{candidates.filter(c => c.available).length}</span></Button></div><span className="list-hint">{t("Obsidian 등록 목록에서 감지")}</span></div>
      <div className="candidate-list" aria-busy={busy}>
        {busy && !connection ? <div className="empty-state"><Icon name="refresh" size={20}/><h2>{t("저장소를 확인하고 있습니다")}</h2></div> : visible.map(c => <Button key={c.path} className={`candidate ${draft?.root === c.path ? 'chosen' : ''}`} onClick={() => c.available ? void choose(c) : setError('경로를 찾을 수 없습니다. 저장소 추가에서 새 위치를 선택하세요.')} aria-disabled={!c.available} title={!c.available ? t("경로를 찾을 수 없습니다. 저장소 추가로 새 위치를 선택하세요.") : undefined}>
          <span className={`vault-icon ${c.source === 'obsidian' ? 'obsidian' : ''}`}><Icon name={c.source === 'obsidian' ? 'book' : 'folder'} size={24}/></span><span className="candidate-copy"><span className="candidate-title">{c.name}<span className="badge">{c.source === 'obsidian' ? 'Obsidian' : c.source === 'saved' ? t("저장된 연결") : t("폴더")}</span></span><span className="path">{c.path}</span></span><span className={`availability ${!c.available ? 'unavailable' : ''}`}>{c.available ? t("사용 가능") : t("경로 확인 필요")}</span>{draft?.root === c.path && <span className="selected-check"><Icon name="check" size={16}/></span>}
        </Button>)}
        {!busy && !error && visible.length === 0 && <div className="empty-state"><div className="empty-icon"><Icon name="folder" size={20}/></div><h2>{query ? t("검색 결과가 없습니다") : t("새로운 저장소를 연결하세요")}</h2><p>{query ? t("다른 이름이나 경로로 검색해 보세요.") : t("등록된 볼트가 없어도 일반 폴더를 선택해 시작할 수 있습니다.")}</p>{!query && <Button className="secondary" onClick={() => void choose()}><Icon name="folder" size={16}/>{t("폴더 직접 선택")}</Button>}</div>}
      </div>
      </details>
    </main>

    <Drawer open={detailsOpen} onClose={()=>setDetailsOpen(false)} id="storage-details" label={t("연결 구성")}>
      <div className="inspector-heading"><Button className="icon-button close-details" aria-label={t("연결 구성 닫기")} onClick={()=>setDetailsOpen(false)}><Icon name="close"/></Button><h2>{t("연결 구성")}</h2><span className="connection-state">{dirty ? t("저장 전 미리보기") : t("저장된 설정")}</span></div>
      <div className="inspector-body" tabIndex={0}>{draft ? <><ConnectionMap compact title={t("문서 연결")} source={draft.root} disabled={busy} nodes={rootNodes}/><HairlineHub className="storage-overview-figure"/></> : <p>{t("저장소를 먼저 선택하세요.")}</p>}</div>
    </Drawer>
    </>}
    </Swap>
    <Dialog open={!!pendingAction}><section role="dialog" aria-modal="true" aria-labelledby="discard-title" className="discard-dialog" onKeyDown={e => {
      if (e.key === 'Escape'&&!savingLeave) { transition(() => setPendingAction(null)); focusBeforeDialog.current?.focus(); }
      if (e.key === 'Tab') {
        const buttons = e.currentTarget.querySelectorAll('button');
        if (e.shiftKey && document.activeElement === buttons[0]) { e.preventDefault(); buttons[buttons.length-1].focus(); }
        else if (!e.shiftKey && document.activeElement === buttons[buttons.length-1]) { e.preventDefault(); buttons[0].focus(); }
      }
    }}><h2 id="discard-title">{t("저장하지 않은 변경이 있습니다")}</h2><p>{uiMessage(dirtySummary)}</p>{leaveError && <p role="alert" className="field-error">{uiMessage(leaveError)}</p>}<div className="dialog-actions"><Button disabled={savingLeave} className="danger-action" onClick={() => { const action = pendingAction; try{discardEditor.current?.();}catch{setGuardError('복구 사본을 정리하지 못했습니다. 편집 내용을 유지합니다.');return;} setPendingAction(null); action?.(); }}>{t("변경 내용 버리기")}</Button><Button disabled={savingLeave} autoFocus data-dialog-initial-focus="true" className="secondary" onClick={() => { transition(() => setPendingAction(null)); focusBeforeDialog.current?.focus(); }}>{t("계속 편집")}</Button><Button className="primary" disabled={savingLeave||!saveEditor.current} title={!saveEditor.current?t("현재 편집 화면에서 저장할 수 없습니다."):undefined} onClick={()=>{const action=pendingAction;setSavingLeave(true);setLeaveError('');void (async()=>{try{if(!await saveEditor.current?.()){setLeaveError('저장하지 못했습니다. 대화상자를 닫고 오류를 확인하거나 다시 시도하세요.');return;}setPendingAction(null);action?.();}catch(e){setLeaveError(`저장하지 못했습니다. ${String(e)}`);}finally{setSavingLeave(false);}})();}}>{savingLeave?t("저장 중…"):t("저장하고 진행")}</Button></div></section></Dialog>
  </div>;
}
