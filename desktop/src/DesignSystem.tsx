import {useEffect,useState,type ReactNode} from 'react';
import {Theme} from '@astryxdesign/core/theme';
import {themes} from './astryx-themes';
type Mode='system'|'light'|'dark';
const currentMode=():Mode=>document.documentElement.dataset.theme==='dark'?'dark':document.documentElement.dataset.theme==='light'?'light':'system';
/** Share the existing macOS theme choice with Astryx; retain the current switcher's guarantees. */
export default function DesignSystem({children}:{children:ReactNode}) {
 const [mode,setMode]=useState<Mode>(currentMode);
 useEffect(()=>{const observer=new MutationObserver(()=>setMode(currentMode()));observer.observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});return()=>observer.disconnect();},[]);
 return <Theme theme={themes.noteption} mode={mode}>{children}</Theme>;
}
