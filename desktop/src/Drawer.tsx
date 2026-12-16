import React, { useLayoutEffect, useRef, useState } from 'react';
/** Overlay layout keeps the workspace width stable; interrupted exits retain content. */
export default function Drawer({ open, onClose, id, label, focusOnOpen = true, children, className = '' }: {open:boolean;onClose:()=>void;id?:string;label:string;focusOnOpen?:boolean;children:React.ReactNode;className?:string}) {
  const [present,setPresent] = useState(open);
  const element = useRef<HTMLElement>(null);
  const opener = useRef<HTMLElement|null>(null);
  const previous = useRef(false);
  const previousFocus=useRef(false);
  useLayoutEffect(() => {
    if (open) {
      if (!previous.current || focusOnOpen && !previousFocus.current) {
        const active=document.activeElement as HTMLElement;
        if(active!==document.body&&!element.current?.contains(active))opener.current=active;
      }
      setPresent(true);
    } else if (previous.current && element.current?.contains(document.activeElement)) {
      const restore = opener.current;
      if (restore?.isConnected) restore.focus({preventScroll:true});
      else document.querySelector<HTMLElement>('nav button[aria-current="page"]')?.focus();
    }
    previous.current = open;previousFocus.current=focusOnOpen;
  },[open,focusOnOpen]);
  useLayoutEffect(() => {
    if (!present) return;
    const el = element.current;
    if (!el) return;
    if (open && focusOnOpen) (el.querySelector<HTMLElement>('button:not(:disabled),input:not(:disabled),[tabindex="0"]') ?? el).focus({preventScroll:true});
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const animation = el.animate(open ? [{opacity:.6,transform:'translateX(20px)'},{opacity:1,transform:'none'}] : [{opacity:1,transform:'none'},{opacity:0,transform:'translateX(20px)'}], {duration:reduced?80:open?320:220,easing:'cubic-bezier(.16,1,.3,1)',fill:'both'});
    void animation.finished.then(()=>{if(!open)setPresent(false);}).catch(()=>{});
    return ()=>animation.cancel();
  },[open,present,focusOnOpen]);
  if (!present) return null;
  return <aside ref={element} id={id} className={`inspector detail-drawer ${className}`} aria-label={label} aria-hidden={!open || undefined} inert={!open || undefined} tabIndex={-1} onKeyDown={e=>{if(e.key==='Escape'&&!document.querySelector('[role="dialog"]')){e.preventDefault();onClose();}}}>{children}</aside>;
}
