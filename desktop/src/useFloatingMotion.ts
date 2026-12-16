import { useLayoutEffect, useState, type RefObject } from 'react';
/** Retain outgoing surfaces only for their visual exit; never delay an action. */
export function useFloatingMotion(open: boolean, element: RefObject<HTMLElement | null>) {
 const [present,setPresent]=useState(open);
 useLayoutEffect(()=>{if(open)setPresent(true);},[open]);
 useLayoutEffect(()=>{
  if(!present||!element.current)return;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const animation=element.current.animate(open
   ? [{opacity:0,transform:reduced?'none':'translateX(-6px)'},{opacity:1,transform:'none'}]
   : [{opacity:1,transform:'none'},{opacity:0,transform:reduced?'none':'translateX(-4px)'}],
   {duration:reduced?80:open?180:120,easing:'cubic-bezier(.16,1,.3,1)',fill:'both'});
  void animation.finished.then(()=>{if(!open)setPresent(false);}).catch(()=>{});
  return()=>animation.cancel();
 },[open,present,element]);
 return present;
}
