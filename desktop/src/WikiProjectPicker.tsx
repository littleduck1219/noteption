import { t, message as uiMessage } from './i18n.mjs';
import { useLocale } from './Locale';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import Button from './Button';
import { useFloatingMotion } from './useFloatingMotion';
import { Text } from '@astryxdesign/core/Text';
import { Icon } from './Icon';
type Project = { id: string; name: string };
export default function WikiProjectPicker({ active, selectedId, onSelect }: { active: boolean; selectedId: string; onSelect: (id: string) => void }) {
 useLocale();
 const [open,setOpen]=useState(false);
 const [query,setQuery]=useState('');
 const [projects,setProjects]=useState<Project[]>([]);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const [reload,setReload]=useState(0);
 const host=useRef<HTMLDivElement>(null);
 const trigger=useRef<HTMLButtonElement>(null);
 const panel=useRef<HTMLDivElement>(null);
 const input=useRef<HTMLInputElement>(null);
 const present=useFloatingMotion(open,panel);
 const [position,setPosition]=useState({left:0,top:16});
 function close(restore=false){setOpen(false);if(restore)trigger.current?.focus();}
 // Button deliberately retains its existing wrapper; locate the native trigger within it.
 useLayoutEffect(()=>{trigger.current=host.current?.querySelector('button') ?? null;},[]);
 useLayoutEffect(()=>{
  if(!open||!present)return;
  const update=()=>{const r=trigger.current?.getBoundingClientRect();if(!r)return;const height=Math.min(480,innerHeight-32);setPosition({left:Math.min(r.right+12,innerWidth-320),top:Math.max(16,Math.min(r.top,innerHeight-height-16))});};
  update();input.current?.focus();window.addEventListener('resize',update);
  const observer=new ResizeObserver(update);if(trigger.current)observer.observe(trigger.current);
  return()=>{window.removeEventListener('resize',update);observer.disconnect();};
 },[open,present]);
 useEffect(()=>{
  if(!open)return;
  let alive=true;setBusy(true);setError('');
  void invoke<{project:Project}[]>('list_projects').then(rows=>{if(alive)setProjects(rows.map(row=>row.project));}).catch(()=>{if(alive)setError('프로젝트를 불러오지 못했습니다.');}).finally(()=>{if(alive)setBusy(false);});
  return()=>{alive=false;};
 },[open,reload]);
 useEffect(()=>{
  if(!open)return;
  const outside=(event:PointerEvent)=>{if(!host.current?.contains(event.target as Node)){close(!!panel.current?.contains(document.activeElement));}};
  const escape=(event:KeyboardEvent)=>{if(event.key==='Escape'){event.preventDefault();close(true);}};
  const focus=(event:FocusEvent)=>{if(!host.current?.contains(event.target as Node))close();};
  document.addEventListener('pointerdown',outside);document.addEventListener('keydown',escape);document.addEventListener('focusin',focus);
  return()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',escape);document.removeEventListener('focusin',focus);};
 },[open]);
 function choose(id:string){close(true);onSelect(id);}
 const visible=projects.filter(project=>project.name.toLocaleLowerCase().includes(query.toLocaleLowerCase()));
 return <div ref={host} className="wiki-nav-picker"><Button className={`nav-item ${active?'active':''}`} aria-label={t("위키")} title={t("위키 프로젝트 선택")} aria-current={active?'page':undefined} aria-expanded={open} aria-haspopup="dialog" aria-controls={open?'wiki-project-picker':undefined} onClick={()=>{setQuery('');setOpen(value=>!value);}}><Icon name="book"/><Text className="nav-label">{t("위키")}</Text></Button>
 {present&&<div aria-hidden={!open||undefined} inert={!open||undefined} ref={panel} id="wiki-project-picker" role="dialog" aria-label={t("위키 프로젝트 선택")} className="wiki-project-popover" style={position}>
 <div className="wiki-picker-heading"><h2>{t("위키 열기")}</h2><Button className="icon-button" aria-label={t("프로젝트 선택 닫기")} onClick={()=>close(true)}><Icon name="close"/></Button></div>
 <div className="search"><Icon name="search"/><input ref={input} aria-label={t("위키 프로젝트 검색")} placeholder={t("프로젝트 검색")} value={query} onChange={event=>setQuery(event.target.value)}/></div>
 <div className="wiki-picker-list" aria-busy={busy}>
 <Button className="wiki-picker-row" aria-current={active&&!selectedId?'page':undefined} onClick={()=>choose('')}><Icon name="book"/><span>{t("전체 문서")}</span>{active&&!selectedId&&<Icon name="check"/>}</Button>
 {busy?<p role="status">{t("프로젝트 불러오는 중…")}</p>:error?<div role="alert"><p>{uiMessage(error)}</p><Button className="secondary" onClick={()=>setReload(value=>value+1)}>{t("다시 시도")}</Button></div>:<>{visible.map(project=><Button className="wiki-picker-row" key={project.id} title={project.name} aria-current={active&&selectedId===project.id?'page':undefined} onClick={()=>choose(project.id)}><Icon name="folder"/><span>{project.name}</span>{active&&selectedId===project.id&&<Icon name="check"/>}</Button>)}{!visible.length&&<p>{query?t("검색 결과가 없습니다."):t("등록된 프로젝트가 없습니다.")}</p>}</>}
 </div></div>}
 </div>;
}
