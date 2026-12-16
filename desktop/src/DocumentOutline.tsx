import { t, message as uiMessage } from './i18n.mjs';
import { useLocale } from './Locale';
import { useEffect, useRef, useState } from 'react';
import Button from './Button';
export default function DocumentOutline({ identity }: { identity: string }) {
 useLocale();
 const anchor=useRef<HTMLElement>(null);
 const [headings,setHeadings]=useState<HTMLElement[]>([]);
 useEffect(()=>{
  const canvas=anchor.current?.closest('.note-canvas');
  if(!canvas)return;
  const update=()=>setHeadings(Array.from(canvas.querySelectorAll<HTMLElement>('.note-render h2,.note-render h3')));
  update();const observer=new MutationObserver(update);observer.observe(canvas.querySelector('.note-content') ?? canvas,{childList:true,subtree:true});
  return()=>observer.disconnect();
 },[identity]);
 return <nav ref={anchor} className="document-outline" aria-label={t("문서 목차")}><p>{t("이 문서에서")}</p>{headings.map((heading,index)=><Button key={index} title={heading.textContent ?? ''} onClick={()=>{heading.scrollIntoView({block:'start',behavior:'instant'});heading.setAttribute('tabindex','-1');heading.focus({preventScroll:true});}}>{heading.textContent}</Button>)}</nav>;
}
