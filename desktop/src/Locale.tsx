import { useSyncExternalStore, useState, useEffect } from 'react';
import { invoke, isTauri } from '@tauri-apps/api/core';
import { getLocale, subscribeLocale, setLocale, t, type Locale } from './i18n.mjs';
import { transition } from './motion';
export function useLocale(){return useSyncExternalStore(subscribeLocale,getLocale,getLocale);}
export function LocaleBridge(){
 const locale=useLocale();
 useEffect(()=>{if(isTauri())void invoke('set_ui_language',{language:locale}).catch(()=>{});},[locale]);
 return null;
}
export function LocaleSetting(){
 const locale=useLocale();
 const [error,setError]=useState('');
 useEffect(()=>{if(isTauri())void invoke('set_ui_language',{language:locale}).catch(()=>setError('native'));},[locale]);
 return <section className="locale-setting" aria-label={t('언어')}><label htmlFor="app-language">{t('언어')}</label><select id="app-language" value={locale} onChange={event=>{const next=event.target.value as Locale;transition(()=>setError(setLocale(next)?'':'storage'));}}><option value="en">English</option><option value="ko">한국어</option></select><p>{t('앱 인터페이스 언어입니다. 프로젝트와 문서 원문은 변경하지 않습니다.')}</p>{error&&<p className="field-error" role="status">{error==='storage'?t('언어를 저장하지 못했습니다. 이번 창에는 적용됩니다.'):t('시스템 메뉴 언어를 적용하지 못했습니다.')}</p>}</section>;
}
