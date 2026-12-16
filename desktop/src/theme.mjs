export const THEME_KEY = 'noteption.theme';
export function readTheme(storage) {
 try { const value=storage.getItem(THEME_KEY); return ['light','dark','system'].includes(value) ? value : 'system'; } catch { return 'system'; }
}
export function applyTheme(root, choice, systemDark) {
 if(choice==='system') delete root.dataset.theme; else root.dataset.theme=choice;
 root.style.colorScheme=choice==='system' ? '' : choice;
}
export function createNativeThemeQueue(setTheme) {
 let pending=Promise.resolve();
 return choice => { const next=pending.then(()=>setTheme(choice==='system'?null:choice)); pending=next.catch(()=>{}); return next; };
}
export function createThemeTransition({root,reduced,start}) {
 let active;
 return mutate => {
  if(active) { active.apply(); active.transition?.skipTransition(); }
  let applied=false;
  const entry={apply(){if(!applied){applied=true;mutate();}},transition:undefined};
  active=entry;
  if(!start || reduced()) { entry.apply();root.classList.remove('theme-changing');active=undefined;return; }
  root.classList.add('theme-changing');
  try {
   entry.transition=start(entry.apply);
   entry.transition.ready.catch(()=>{entry.apply();});
   entry.transition.finished.catch(()=>{}).then(()=>{entry.apply();if(active===entry){root.classList.remove('theme-changing');active=undefined;}});
  } catch {entry.apply();if(active===entry){root.classList.remove('theme-changing');active=undefined;}}
 };
}
