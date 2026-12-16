import { flushSync } from 'react-dom';
type ViewTransition = { finished: Promise<void>; ready?: Promise<void>; updateCallbackDone: Promise<void>; skipTransition: () => void };
let active: ViewTransition | undefined;
/** Skip interrupted visuals, but commit every requested state update exactly once. */
export function transition(action: () => void) {
  active?.skipTransition();
  const doc = document as Document & { startViewTransition?: (callback: () => void) => ViewTransition };
  if (!doc.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) { action(); return; }
  let applied = false;
  const apply = () => { if (!applied) { applied = true; flushSync(action); } };
  try {
    const current = doc.startViewTransition(apply);
    active = current;
    void current.ready?.catch(() => current.skipTransition());
    void current.updateCallbackDone.catch(apply);
    void current.finished.catch(() => {}).finally(() => { if (active === current) active = undefined; });
  } catch { apply(); }
}

/** Animate layout changes with transforms, without interpolating layout properties. */
let navigationAnimations: Animation[] = [];
export function transitionNavigation(action: () => void) {
 const screen=document.querySelector<HTMLElement>('.screen');
 const before=screen?.getBoundingClientRect();
 navigationAnimations.forEach(animation=>animation.cancel());
 navigationAnimations=[];
 flushSync(action);
 const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
 if(screen&&before&&screen.animate) {
  const after=screen.getBoundingClientRect();
  navigationAnimations.push(screen.animate(reduced
   ? [{opacity:.88},{opacity:1}]
   : [{transform:`translateX(${before.left-after.left}px)`,opacity:.8},{transform:'translateX(0)',opacity:1}],
   {duration:reduced?80:260,easing:'cubic-bezier(.16,1,.3,1)'}));
 }
 const nav=document.querySelector<HTMLElement>('.app-topbar nav');
 if(nav?.animate)navigationAnimations.push(nav.animate([{opacity:.55},{opacity:1}],{duration:reduced?80:180}));
}
