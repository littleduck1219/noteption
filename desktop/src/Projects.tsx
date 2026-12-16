import { t, message as uiMessage } from './i18n.mjs';
import { useLocale } from './Locale';
import { EmptyState } from './EmptyState';
import { HStack } from '@astryxdesign/core/HStack';
import { VStack } from '@astryxdesign/core/VStack';
import { Heading } from '@astryxdesign/core/Heading';
import { Text } from '@astryxdesign/core/Text';
import Button from './Button';
import Drawer from './Drawer';
import Swap from './Swap';
import { lineDiff, slugError, shortenProjectPath } from './project-preview.mjs';
import { transition } from './motion';
import ConnectionMap from './ConnectionMap';
import { Icon } from './Icon';
import StatusBadge from './ProjectStatus';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';

type Project = { id: string; name: string; slug: string; projectPath: string; wikiRoot: string; storageRoot: string; central?: boolean; sourceStatus?: string; sourcePathHints?: string[] };
type Status = { project: Project; missing: string[]; documentsAvailable: boolean; localSourceState: string; runbookNeedsReview: boolean };
type Change = { path: string; action: string; before: string | null; after: string; area: string };
type Plan = { id: string; project: Project; changes: Change[]; warnings: string[] };
type Report = { success: boolean; message: string; written: string[]; failedPath: string | null; project: Project; runbookNeedsReview: boolean };
function sourceLocation(project: Project) {
  return project.projectPath || t("이 기기의 소스 연결 필요");
}
function sourceDescription(project: Project) {
  return project.projectPath ? project.projectPath : project.sourcePathHints?.length ? t("기록된 경로: {0} (현재 PC 및 원격 접속 상태 미확인)", project.sourcePathHints.join(', ')) : t("이 PC의 프로젝트 폴더 또는 원격 소스 위치가 등록되지 않았습니다");
}
function sourceState(status: Status) {
  return t(status.localSourceState === "accessible" ? "이 기기의 소스 폴더 접근 가능" : status.localSourceState === "unavailable" ? "이 기기의 소스 경로 확인 필요" : "이 기기의 소스 연결 필요");
}
function sourceReason(status: Status) {
  const reason = status.localSourceState === 'accessible'
    ? t("등록된 소스 폴더가 이 기기에 있고 목록을 읽을 수 있습니다. 같은 프로젝트인지와 원격 동기화 상태는 확인하지 않았습니다.")
    : status.localSourceState === 'unavailable'
    ? t("등록된 경로가 이 기기에 없거나 접근할 수 없습니다. 다른 기기의 경로일 수 있으며 정확한 원인은 확인되지 않았습니다.")
    : t("이 기기에 등록된 소스 경로가 없습니다. 다른 기기의 경로 기록은 현재 연결로 사용하지 않습니다.");
  return `${sourceState(status)}. ${reason}${status.project.projectPath ? `\n${status.project.projectPath}` : ''}`;
}
function missingLabels(missing: string[]) {
  const wiki = missing.filter(path => path !== '프로젝트 폴더' && path !== '.noteption/CODEX.md').length;
  return [wiki ? t('위키 문서 {0}개 누락', wiki) : '', missing.includes('프로젝트 폴더') ? t('프로젝트 폴더 확인 필요') : '', missing.includes('.noteption/CODEX.md') ? t('프로젝트 연결 안내 파일 누락') : ''].filter(Boolean).join(' · ');
}

const actionLabels: Record<string, string> = { create: '생성', update: '수정', preserve: '보존' };

export default function Projects({ storageRoot, onSettings, onWiki, onCheatsheets }: { storageRoot: string | null; onSettings: () => void; onWiki: (id: string) => void; onCheatsheets: (id: string) => void }) {
 useLocale();
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [projects, setProjects] = useState<Status[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [focusDrawer, setFocusDrawer] = useState(false);
  const request = useRef(0);
  const listRequest = useRef(0);
  const operation = useRef(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const [root, setRoot] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [query, setQuery] = useState('');
  const [plan, setPlan] = useState<Plan | null>(null);
  const [file, setFile] = useState(0);
  const [report, setReport] = useState<Report | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function load() {
    const ticket = ++listRequest.current;
    setLoading(true); setLoadError('');
    try { const result = await invoke<Status[]>('list_projects'); if (ticket === listRequest.current) setProjects(result); }
    catch (e) { if (ticket === listRequest.current) setLoadError(`프로젝트 목록을 불러오지 못했습니다. 새로고침해 다시 시도하세요. ${String(e)}`); }
    finally { if (ticket === listRequest.current) setLoading(false); }
  }
  useEffect(() => { void load(); return () => { request.current++; listRequest.current++; }; }, []);
  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      if(document.querySelector('[role="dialog"][aria-modal="true"]'))return;
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'f') { event.preventDefault(); searchRef.current?.focus(); }
      if ((event.metaKey || event.ctrlKey) && event.key === 'ArrowRight') {
        event.preventDefault(); setFocusDrawer(true); setDetailsOpen(true);
        requestAnimationFrame(() => document.getElementById('project-details')?.focus());
      }
    };
    window.addEventListener('keydown', keydown); return () => window.removeEventListener('keydown', keydown);
  }, []);
  function invalidate() { request.current++; transition(() => { setPlan(null); setReport(null); setError(''); setQuery(''); }); }
  async function choose() {
    if (operation.current) return;
    operation.current = true; setBusy(true); setError('');
    const ticket = ++request.current;
    try {
      const item = await invoke<{ path: string; name: string } | null>('choose_project');
      if (!item || ticket !== request.current) return;
      setFocusDrawer(true); setDetailsOpen(true); setSelectedId(null); setRoot(item.path); setName(item.name);
      setSlug(item.name.toLowerCase().replace(/[^a-z0-9가-힣]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30) || 'project');
      invalidate();
    } catch (e) { if (ticket === request.current) setError(`프로젝트 폴더를 선택하지 못했습니다. 다시 선택하세요. ${String(e)}`); }
    finally { operation.current = false; setBusy(false); }
  }
  function select(status: Status) {
    setFocusDrawer(false); setDetailsOpen(true); setSelectedId(status.project.id); setRoot(status.project.projectPath); setName(status.project.name); setSlug(status.project.slug); invalidate();
  }
  async function preview() {
    if (operation.current || slugError(slug) || !name.trim()) return;
    operation.current = true; const ticket = ++request.current;
    setBusy(true); setError(''); setReport(null);
    try { const data = await invoke<Plan>('preview_project', { root, name, slug }); if (ticket !== request.current) return; setFocusDrawer(true); setDetailsOpen(true); transition(() => { setPlan(data); setFile(0); setQuery(''); }); }
    catch (e) { if (ticket === request.current) setError(`미리보기를 만들지 못했습니다. 입력과 저장소를 확인한 뒤 다시 시도하세요. ${String(e)}`); }
    finally { operation.current = false; setBusy(false); }
  }
  async function apply() {
    if (!plan || operation.current) return;
    operation.current = true; const ticket = ++request.current;
    setBusy(true); setError('');
    try {
      const result = await invoke<Report>('apply_project', { planId: plan.id });
      if (ticket !== request.current) return;
      setReport(result); setSelectedId(result.project.id);
      void load();
    } catch (e) { if (ticket === request.current) { setError(`적용하지 못했습니다. 파일 상태를 확인하고 미리보기를 다시 만드세요. ${String(e)}`); setPlan(null); } }
    finally { operation.current = false; setBusy(false); }
  }
  const list = projects ?? [];
  const selected = list.find(p => p.project.id === selectedId);
  const candidate = plan?.changes[file];
  const matches = (value: string) => value.toLowerCase().includes(query.toLowerCase());
  const change = candidate && matches(candidate.path) ? candidate : undefined;
  const shown = plan?.changes.filter(item => matches(item.path)) ?? [];
  const diff = useMemo(() => change ? lineDiff(change.before ?? '', change.after) : null, [change]);
  const validation = uiMessage(slugError(slug));
  const filteredProjects = list.filter(p => matches(`${p.project.name} ${p.project.projectPath} ${(p.project.sourcePathHints ?? []).join(' ')}`));
  const counts = (action: string) => plan?.changes.filter(c => c.action === action).length ?? 0;

  return <>
    <main className="workspace project-workspace" aria-label={t("프로젝트 화면")} tabIndex={0}>
      <HStack as="section" className="workspace-heading" hAlign="between" vAlign="center" gap={4}><VStack className="workspace-intro" gap={1}><Heading level={1} className="workspace-title">{t("프로젝트")}</Heading><Text type="supporting" color="secondary">{t("소스 폴더와 지식 저장소의 연결을 관리합니다.")}</Text></VStack><HStack className="heading-actions" gap={2}>{(selected || root || plan) && <Button className="secondary" title={t("프로젝트 상세 · F6으로 이동")} aria-expanded={detailsOpen} aria-controls="project-details" onClick={() => { setFocusDrawer(true); setDetailsOpen(value => !value); }}>{plan ? t("적용 및 상세") : t("프로젝트 상세")}</Button>}<Button className="primary" onClick={() => void choose()} disabled={busy || !storageRoot} title={!storageRoot ? t("연결 설정에서 저장소를 먼저 연결하세요.") : busy ? t("현재 작업을 마친 뒤 연결할 수 있습니다.") : undefined}><Icon name="plus" size={16}/>{t("프로젝트 연결")}</Button></HStack></HStack>
      <HStack className="toolbar" gap={2}><HStack className="search" gap={2}><Icon name="search" size={16}/><input ref={searchRef} aria-label={plan ? t("변경 파일 검색") : t("프로젝트 검색")} placeholder={plan ? t("파일 경로로 검색") : t("이름 또는 경로로 검색")} value={query} onChange={e => setQuery(e.target.value)}/></HStack><Button className="icon-button" onClick={() => { void load(); }} disabled={loading} aria-label={t("프로젝트 목록 새로고침")}><Icon name="refresh" size={18}/></Button></HStack>
      <Swap identity={plan?`preview:${plan.id}`:'collection'} className="project-content">{plan ? <>
        <div className="list-heading"><div className="change-counts"><span className="create">{t("생성")}{counts('create')}</span><span className="update">{t("수정")}{counts('update')}</span><span>{t("보존")}{counts('preserve')}</span></div><span className="list-hint">{report ? t("적용 계획 · 실제 기록 {0}개", report.written.length) : t("아직 파일을 변경하지 않았습니다")}</span></div>
        <div className="project-preview-layout"><div className="file-list" tabIndex={-1} aria-label={t("변경 파일 목록")}>{plan.changes.map((item, i) => matches(item.path) && <Button key={item.path} className={`file-row ${file === i ? 'selected' : ''}`} aria-pressed={file === i} onClick={() => transition(() => setFile(i))}><span className={`file-action ${report ? 'applied' : item.action}`}>{report ? report.written.includes(item.path) ? t("기록됨") : item.action === 'preserve' ? t("보존") : t("미기록") : t(actionLabels[item.action])}</span><span className="file-path" title={item.path}>{shortenProjectPath(item.path, plan.project, t).split('/').map((part, index) => <React.Fragment key={index}>{index > 0 && <>/<wbr/></>}{part}</React.Fragment>)}</span></Button>)}{!shown.length && <p className="note-list-empty">“{query}{t("”와 일치하는 파일이 없습니다.")}</p>}</div>
        {change && <section className="file-preview" aria-label={t("선택한 파일 미리보기")}><div className="preview-heading"><span>{t(actionLabels[change.action])} · {change.path.split('/').slice(-1)[0]}</span><span>{{ registry: t("로컬 프로젝트 목록"), wiki: t("프로젝트 위키"), project: t("프로젝트 폴더 포인터"), pointer: t("프로젝트 폴더 포인터"), index: t("위키 인덱스") }[change.area] ?? change.area}</span></div>{diff?.coarse && <p className="field-hint">{t("변경량이 많아 앞뒤의 동일한 줄을 제외한 범위를 강조합니다.")}</p>}<div className="preview-columns">{change.before !== null && <div><h3>{t("현재 내용")}{change.action === 'preserve' ? t(" · 그대로 유지") : ''}</h3><pre tabIndex={0} aria-label={t("현재 파일 내용")}>{diff?.before.map((line, i) => <span key={i} className={`diff-line ${line.changed && change.action !== 'preserve' ? 'diff-removed' : ''}`}>{line.changed && change.action !== 'preserve' ? '− ' : '  '}{line.text}{'\n'}</span>)}</pre></div>}{change.action !== 'preserve' && <div><h3>{change.before === null ? t("생성할 내용") : t("변경 후 내용")}</h3><pre tabIndex={0} aria-label={t("변경 후 파일 내용")}>{diff?.after.map((line, i) => <span key={i} className={`diff-line ${line.changed ? 'diff-added' : ''}`}>{line.changed ? '+ ' : '  '}{line.text}{'\n'}</span>)}</pre></div>}</div></section>}</div>
      </> : <div className="project-collection project-rows" tabIndex={-1} aria-label={t("등록된 프로젝트")} aria-busy={loading}>
        {projects === null && loading && <div className="project-skeletons project-collection-message" aria-label={t("프로젝트 불러오는 중")}>{[0,1,2].map(i => <div className="project-row skeleton" key={i}/>)}</div>}
        {loadError && <div className="error-message project-collection-message" role="alert">{uiMessage(loadError)}<Button className="secondary" onClick={() => void load()}>{t("다시 시도")}</Button></div>}
        {filteredProjects.map(status => <Button className={`project-row ${selectedId === status.project.id ? 'chosen' : ''}`} aria-pressed={selectedId === status.project.id} title={t("프로젝트 선택 · F6으로 상세 이동")} key={status.project.id} onClick={() => select(status)}><VStack as="span" className="project-row-identity" gap={1}><span className="project-row-heading"><span className="project-row-name" title={status.project.name}>{status.project.name}</span><span className="path" title={sourceDescription(status.project)}>{sourceLocation(status.project)}</span></span><span className="project-row-statuses">
          <StatusBadge label={t(status.documentsAvailable ? "문서 ✓" : "문서 확인")} health={{ kind: 'docs', available: status.documentsAvailable }} warning={!status.documentsAvailable} detail={`${t(status.documentsAvailable ? "등록된 문서 폴더가 있고 목록을 읽을 수 있습니다. 개별 문서의 저장 가능 여부와 기기 간 동기화 완료는 확인하지 않았습니다." : "등록된 문서 폴더가 없거나 목록을 읽을 수 없습니다. 저장소 경로와 접근 권한을 확인하세요.")}\n${status.project.wikiRoot}`}/>
          <StatusBadge label={t(status.localSourceState === 'accessible' ? "소스 ✓" : status.localSourceState === 'unavailable' ? "소스 확인" : "소스 미연결")} health={{ kind: 'source', available: status.localSourceState === 'accessible' }} warning={status.localSourceState !== 'accessible'} detail={sourceReason(status)}/>
          {status.missing.length > 0 && <StatusBadge label={t("누락 {0}", status.missing.length)} warning detail={`${t("필수 문서 또는 연결 안내 파일을 등록된 위치에서 찾지 못했습니다.")}\n${status.missing.join('\n')}`}/>}
          {status.runbookNeedsReview && <StatusBadge label={t("실행 검토")} warning detail={t("실행 안내 문서가 없거나 검토 표시·미확인 항목이 남아 있습니다. 실제 실행 절차를 확인해야 합니다.")}/>}
        </span></VStack><span className="project-row-chevron" aria-hidden="true"><Icon name="chevron" size={16}/></span></Button>)}
        {projects !== null && !loading && !loadError && !list.length && <EmptyState className="project-collection-message" headingLevel={2} icon={<Icon name="grid" size={20}/>} title={storageRoot ? t("첫 프로젝트를 연결하세요") : t("저장소를 먼저 연결하세요")} action={!storageRoot && <Button className="secondary" onClick={onSettings}>{t("연결 설정 열기")}<Icon name="arrow" size={16}/></Button>}/>}
        {projects !== null && list.length > 0 && !filteredProjects.length && <p className="note-list-empty project-collection-message">“{query}{t("”와 일치하는 프로젝트가 없습니다.")}</p>}
      </div>}
      {!detailsOpen && error && <div className="error-message" role="alert">{uiMessage(error)}</div>}
      </Swap><div className="project-footer"><span>{plan ? '' : projects === null ? '' : t("{0}개 프로젝트", list.length)}</span></div>
    </main>
    <Drawer open={detailsOpen} onClose={() => setDetailsOpen(false)} id="project-details" label={t("프로젝트 연결 상세")} focusOnOpen={focusDrawer} className="inspector">
      <div className="inspector-heading"><Button className="icon-button close-details" aria-label={t("프로젝트 상세 닫기")} onClick={() => setDetailsOpen(false)}><Icon name="close" size={18}/></Button><h2>{name || t("연결할 프로젝트")}</h2><span className={`connection-state ${report?.success ? 'saved' : plan ? 'draft' : 'neutral'}`}>{report?.success ? t("연결 적용됨") : plan ? t("적용 전 미리보기") : selected || root ? t("프로젝트 선택됨") : t("선택 대기")}</span></div>
      <div className="inspector-body" tabIndex={0}>
        {selected && !plan && <ConnectionMap compact title={t("지식 연결")} source={selected.project.name} nodes={[
          { id: 'wiki', title: t("프로젝트 위키"), detail: selected.project.wikiRoot, state: selected.documentsAvailable ? 'navigation' : 'missing', onClick: () => onWiki(selected.project.id) },
          { id: 'cheatsheets', title: t("관련 치트시트"), detail: t("연결된 치트시트 찾아보기"), state: 'navigation', onClick: () => onCheatsheets(selected.project.id) },
        ]}/>}

        {selected && !plan && <div className="save-preview"><p>{t(selected.documentsAvailable ? "문서 사용 가능" : "문서 위치 확인 필요")} · {sourceState(selected)}</p><p>{t("문서 접근 상태는 기기 간 동기화 완료를 의미하지 않습니다.")}</p><p>{sourceDescription(selected.project)}</p></div>}{selected || root ? <><span className="field-label">{t("프로젝트 폴더")}</span><div className="root-path">{root || (selected ? sourceLocation(selected.project) : t("소스 위치 미등록"))}</div><label className="field-label" htmlFor="project-name">{t("프로젝트 이름")}</label><input id="project-name" value={name} readOnly={busy || !!report} onChange={e => { setName(e.target.value); invalidate(); }}/><label className="field-label" htmlFor="project-slug">{t("프로젝트 ID · 위키 폴더명")}</label><input aria-invalid={!!validation} aria-describedby="project-slug-hint" id="project-slug" value={slug} readOnly={busy || !!report} onChange={e => { setSlug(e.target.value); invalidate(); }}/><p id="project-slug-hint" className={validation ? "field-error" : "field-hint"}>{validation || t("영문·숫자·한글·하이픈·밑줄, 최대 100바이트")}</p><div className="section-divider"/><span className="field-label">{t("저장된 위키 저장소")}</span><div className="root-path">{storageRoot ?? t("저장소 설정 필요")}</div>{plan && <><span className="field-label">{t("프로젝트 위키 위치")}</span><div className="root-path">{plan.project.wikiRoot}</div>{plan.warnings.map((warning, i) => <p className="warning" key={i}>{uiMessage(warning)}</p>)}</>}{selected && !plan && (selected.missing.length > 0 || selected.runbookNeedsReview) && <div className="save-preview">{selected.missing.length > 0 && <p>{t("누락")}{selected.missing.length}{t("개:")}{selected.missing.map(path=>path === '프로젝트 폴더' ? t('프로젝트 폴더') : path).join(', ')}</p>}{selected.runbookNeedsReview && <p>{t("Runbook 검토 필요")}</p>}</div>}</> : <div className="inspector-placeholder"><p>{t("프로젝트 폴더를 선택하면")}<br/>{t("연결할 문서를 확인할 수 있습니다.")}</p></div>}

      </div>
      <div className="inspector-footer">        {report && <div role={report.success ? 'status' : 'alert'} className={report.success ? 'success-message report-message' : 'error-message'}><strong>{report.success ? report.runbookNeedsReview ? t("연결 적용 완료 · Runbook 검토 필요") : t("연결 적용 완료") : t("적용을 완료하지 못했습니다")}</strong><p>{uiMessage(report.message)}</p><span>{t("기록한 파일")}{report.written.length}{t("개")}</span>{report.failedPath && <p>{t("실패 위치:")}{report.failedPath}</p>}{report.written.length > 0 && <details><summary>{t("적용 파일 보기")}</summary><ul>{report.written.map(path => <li key={path}>{path}</li>)}</ul></details>}{selected && <p>{t("필수 파일 누락:")}{selected.missing.length}{t("개")}</p>}</div>}{error && <div role="alert" className="error-message">{uiMessage(error)}</div>}{report?.success ? <Button className="primary save-button" onClick={() => onWiki(report.project.id)}>{t("위키 열기")}<Icon name="arrow" size={16}/></Button> : plan && !report ? <><Button className="primary save-button" disabled={busy} onClick={() => void apply()}>{busy ? t("적용 중…") : t("미리보기 내용으로 연결 적용")}<Icon name="arrow" size={16}/></Button><Button className="text-button" disabled={busy} onClick={() => { invalidate(); }}>{t("미리보기 닫기")}</Button></> : <Button className="primary save-button" disabled={busy || !root || !name.trim() || !!validation || !storageRoot} title={validation || (!root ? t("프로젝트 폴더를 선택하세요.") : !name.trim() ? t("프로젝트 이름을 입력하세요.") : !storageRoot ? t("저장소를 먼저 연결하세요.") : undefined)} onClick={() => void preview()}>{busy ? t("확인 중…") : report ? t("미리보기 다시 만들기") : t("변경 파일 미리보기")}<Icon name="arrow" size={16}/></Button>}{report && <Button className="secondary" onClick={() => { const project = report.project; invalidate(); setSelectedId(project.id); setRoot(project.projectPath); setName(project.name); setSlug(project.slug); setDetailsOpen(false); }}>{t("프로젝트 목록으로")}</Button>}</div>
    </Drawer>
  </>;
}
