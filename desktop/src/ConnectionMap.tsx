import { t, message as uiMessage } from './i18n.mjs';
import { useLocale } from './Locale';
import Button from './Button';
import React, { useState } from 'react';
import { Icon } from './Icon';
export type ConnectionState = 'connected'|'disconnected'|'adding'|'removing'|'missing'|'navigation'|'unknown'|'unavailable'|'invalid';
export type ConnectionNode = {id:string;title:string;detail?:string;connected?:boolean;saved?:boolean;toggle?:boolean;changed?:boolean;disabled?:boolean;state?:ConnectionState;children?:ConnectionNode[];onClick:()=>void};
export function nodeState(n:ConnectionNode):ConnectionState {
  if(n.state)return n.state;
  if(typeof n.connected!=='boolean')return 'navigation';
  if(n.changed ?? n.connected!==n.saved)return n.connected?'adding':'removing';
  return n.connected?'connected':'disconnected';
}
const labels:Record<ConnectionState,string>={connected:'연결됨',disconnected:'연결 안 됨',adding:'연결 예정',removing:'해제 예정',missing:'확인 필요',navigation:'열기',unknown:'확인 중',unavailable:'확인 불가',invalid:'경로 오류'};
export default function ConnectionMap({title,source,nodes,compact=false,disabled=false,hideHeading=false}:{title:string;source:string;nodes:ConnectionNode[];compact?:boolean;disabled?:boolean;hideHeading?:boolean}) {
 useLocale();
 const [query,setQuery]=useState('');
 function branches(items:ConnectionNode[]):React.ReactNode {return items.filter(n=>`${n.title} ${n.detail??''}`.toLocaleLowerCase().includes(query.toLocaleLowerCase())||n.children?.length).map(n=>{const state=nodeState(n);return <div className={`map-branch ${state} ${state==='adding'||state==='removing'?'pending':''}`} key={n.id}>
 <Button className="map-node" type="button" disabled={disabled||n.disabled} aria-pressed={n.toggle?n.connected:undefined} onClick={n.onClick}><span className="node-port"/><span><strong>{n.title}</strong>{n.detail&&<small>{n.detail}</small>}</span><span className="node-state">{t(labels[state])}<Icon name={n.toggle?'link':'chevron'} size={16}/></span></Button>
 {n.children&&<div className="map-children">{branches(n.children)}</div>}</div>});}
 return <section className={`connection-map ${compact?'compact':''}`} aria-label={title}>{!hideHeading&&<div className="map-heading">{compact?<h4>{title}</h4>:<h2>{title}</h2>}</div>}<div className="map-source map-source-compact"><Icon name="folder" size={20}/><strong>{source}</strong></div>{nodes.length>6&&<input aria-label={t("연결 노드 검색")} placeholder={t("프로젝트 찾기")} value={query} onChange={e=>setQuery(e.target.value)}/>}<div className="map-branches">{branches(nodes)}{!nodes.length&&<p className="field-hint">{t("표시할 연결이 없습니다.")}</p>}</div></section>;
}
