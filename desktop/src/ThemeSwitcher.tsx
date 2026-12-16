import { t, message as uiMessage } from './i18n.mjs';
import { useLocale } from './Locale';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { isTauri } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { useFloatingMotion } from './useFloatingMotion';
import { Icon } from './Icon';
import { THEME_KEY, readTheme, applyTheme, createThemeTransition, createNativeThemeQueue, type ThemeChoice } from './theme.mjs';
const choices = [{value:'system',label:'시스템',icon:'monitor'}, {value:'light',label:'라이트',icon:'sun'}, {value:'dark',label:'다크',icon:'moon'}] as const;
const nativeTheme = createNativeThemeQueue(theme => getCurrentWindow().setTheme(theme));
/** Apply the saved native appearance even when the Settings page is closed. */
export function ThemeStartup(){
 useEffect(()=>{
  let choice:ThemeChoice='system';try{choice=readTheme(localStorage);}catch{}
  applyTheme(document.documentElement,choice,false);
  if(isTauri())void nativeTheme(choice).catch(()=>{});
 },[]);
 return null;
}
export default function ThemeSwitcher({onError, compact=false, showLabels=false}: {onError?: (message: string) => void; compact?: boolean; showLabels?: boolean}) {
 useLocale();
 const [open,setOpen]=useState(false);
 const host=useRef<HTMLDivElement>(null);
 const panel=useRef<HTMLDivElement>(null);
 const present=useFloatingMotion(open&&compact,panel);
 const trigger=useRef<HTMLButtonElement>(null);
 const [position,setPosition]=useState({left:0,top:16});
 useEffect(()=>{if(!compact)setOpen(false);},[compact]);
 useLayoutEffect(()=>{
  if(!open||!compact||!present)return;
  const update=()=>{const r=trigger.current?.getBoundingClientRect();if(r)setPosition({left:Math.min(r.right+12,innerWidth-200),top:Math.max(16,Math.min(r.top,innerHeight-184))});};
  update();buttons.current[choices.findIndex(item=>item.value===choiceRef.current)]?.focus();
  const observer=new ResizeObserver(update);if(trigger.current)observer.observe(trigger.current);
  window.addEventListener('resize',update);
  return()=>{observer.disconnect();window.removeEventListener('resize',update);};
 },[open,compact,present]);
 useEffect(()=>{
  if(!open)return;
  const outside=(event:PointerEvent)=>{if(!host.current?.contains(event.target as Node))setOpen(false);};
  const focus=(event:FocusEvent)=>{if(!host.current?.contains(event.target as Node))setOpen(false);};
  const escape=(event:KeyboardEvent)=>{if(event.key==='Escape'){event.preventDefault();setOpen(false);trigger.current?.focus();}};
  document.addEventListener('pointerdown',outside);document.addEventListener('focusin',focus);document.addEventListener('keydown',escape);
  return()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('focusin',focus);document.removeEventListener('keydown',escape);};
 },[open]);
 const [choice,setChoice]=useState<ThemeChoice>(()=>{try{return readTheme(localStorage);}catch{return 'system';}});
 const [storageError,setStorageError]=useState('');
 const [nativeError,setNativeError]=useState('');
 const alive=useRef(true);
 const nativeRequest=useRef(0);
 const choiceRef=useRef(choice);
 const buttons=useRef<(HTMLButtonElement|null)[]>([]);
 const change=useRef<ReturnType<typeof createThemeTransition>|null>(null);
 if(!change.current) change.current=createThemeTransition({root:document.documentElement,reduced:()=>matchMedia('(prefers-reduced-motion: reduce)').matches,start:document.startViewTransition?.bind(document)});
 function syncNative(next:ThemeChoice){
  if(!isTauri())return;
  const request=++nativeRequest.current;
  void nativeTheme(next).then(()=>{
   if(alive.current && request===nativeRequest.current)setNativeError('');
  }).catch(()=>{
   if(!alive.current || request!==nativeRequest.current)return;
   const message=t("창 테마를 적용하지 못했습니다.");
   setNativeError(message);onError?.(message);
  });
 }
 useEffect(()=>{
  alive.current=true;
  applyTheme(document.documentElement,choiceRef.current,false);
  syncNative(choiceRef.current);
  return ()=>{alive.current=false;++nativeRequest.current;};
 },[]);
 function select(next:ThemeChoice){
  if(next===choiceRef.current)return;
  choiceRef.current=next;
  setStorageError('');
  try{localStorage.setItem(THEME_KEY,next);}catch{const message=t("테마를 저장하지 못했습니다. 이번 창에는 적용됩니다.");setStorageError(message);onError?.(message);}
  syncNative(next);
  change.current!(()=>{applyTheme(document.documentElement,next,matchMedia('(prefers-color-scheme: dark)').matches);flushSync(()=>setChoice(next));});
 }
 const controls=<div className="theme-switch" role="radiogroup" aria-label={t("테마")}>{choices.map((item,index)=><button key={item.value} ref={el=>{buttons.current[index]=el;}} type="button" role="radio" aria-label={t(item.label)} title={t(item.label)} aria-checked={choice===item.value} tabIndex={choice===item.value?0:-1} onClick={()=>{select(item.value);if(compact){setOpen(false);trigger.current?.focus();}}} onKeyDown={event=>{
  let target=index;
  if(event.key==='ArrowRight'||event.key==='ArrowDown')target=(index+1)%3;
  else if(event.key==='ArrowLeft'||event.key==='ArrowUp')target=(index+2)%3;
  else if(event.key==='Home')target=0;
  else if(event.key==='End')target=2;
  else return;
  event.preventDefault();buttons.current[target]?.focus();select(choices[target].value);
 }}><Icon name={item.icon}/>{(compact||showLabels)&&<span>{t(item.label)}</span>}</button>)}</div>; return <div ref={host} className={`theme-control ${compact?'theme-compact':''}`}>
 {compact?<><button ref={trigger} type="button" className="theme-popover-trigger icon-button" aria-label={t("테마 선택")} title={t("테마 선택")} aria-expanded={open} aria-haspopup="dialog" aria-controls={open?'theme-picker':undefined} onClick={()=>setOpen(value=>!value)}><Icon name={choices.find(item=>item.value===choice)?.icon ?? 'monitor'}/></button>{present&&<div ref={panel} aria-hidden={!open||undefined} inert={!open||undefined} id="theme-picker" className="theme-popover" role="dialog" aria-label={t("테마 선택")} style={position}><p>{t("테마")}</p>{controls}</div>}</>:controls}
 {(storageError||nativeError)&&<span className="theme-error" role="status" title={uiMessage(storageError||nativeError)}>{uiMessage(storageError||nativeError)}</span>}</div>;
}
