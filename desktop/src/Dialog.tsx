import React,{useLayoutEffect,useRef,useState} from 'react';
export default function Dialog({open,children}:{open:boolean;children:React.ReactNode}){
 const [present,setPresent]=useState(open);const ref=useRef<HTMLDivElement>(null);
 useLayoutEffect(()=>{if(open)setPresent(true);},[open]);
 useLayoutEffect(()=>{if(!present||!ref.current)return;const el=ref.current;
 if(open)(el.querySelector<HTMLButtonElement>('[data-dialog-initial-focus="true"]')??el.querySelector<HTMLButtonElement>('button:not(.danger-action)'))?.focus();
 const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
 const a=el.animate(open?[{opacity:0},{opacity:1}]:[{opacity:1},{opacity:0}],{duration:reduced?80:130,fill:'both'});
 void a.finished.then(()=>{if(!open)setPresent(false);}).catch(()=>{});return()=>a.cancel();},[open,present]);
 return present?<div ref={ref} className="modal-backdrop" inert={!open||undefined} aria-hidden={!open||undefined}>{children}</div>:null;
}
