import { useLayoutEffect, useRef } from 'react';

/** Follow committed navigation so a pending unsaved-changes guard cannot move selection. */
export function useNavIndicator(selected: string) {
  const navRef = useRef<HTMLElement>(null);
  const indicatorRef = useRef<HTMLSpanElement>(null);
  const animation = useRef<Animation | null>(null);
  const initialized = useRef(false);
  useLayoutEffect(() => {
    const nav = navRef.current, indicator = indicatorRef.current;
    if (!nav || !indicator) return;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const update = (animate: boolean) => {
      const active = nav.querySelector<HTMLElement>('[aria-current="page"]');
      if (!active) return;
      const previous = indicator.getBoundingClientRect();
      animation.current?.cancel();
      const target = active.getBoundingClientRect(), parent = nav.getBoundingClientRect();
      const x = target.left - parent.left - nav.clientLeft + nav.scrollLeft;
      const y = target.top - parent.top - nav.clientTop + nav.scrollTop;
      indicator.style.width = `${target.width}px`;
      indicator.style.height = `${target.height}px`;
      indicator.style.transform = `translate(${x}px, ${y}px)`;
      indicator.style.visibility = 'visible';
      if (animate && initialized.current && !reduced.matches && previous.width && indicator.animate) {
        animation.current = indicator.animate([
          { transform: `translate(${previous.left - parent.left - nav.clientLeft + nav.scrollLeft}px, ${previous.top - parent.top - nav.clientTop + nav.scrollTop}px) scaleX(${previous.width / target.width})` },
          { transform: `translate(${x}px, ${y}px) scaleX(1)` },
        ], { duration: 220, easing: 'cubic-bezier(.16, 1, .3, 1)' });
      }
      initialized.current = true;
    };
    update(true);
    const sizes = () => [nav, ...nav.querySelectorAll('button')].map(el => `${el.clientWidth}:${el.clientHeight}`).join(',');
    let measured = sizes();
    const observer = new ResizeObserver(() => {
      const next = sizes();
      if (next !== measured) { measured = next; update(false); }
    });
    observer.observe(nav);
    nav.querySelectorAll('button').forEach(button => observer.observe(button));
    const stopMotion = () => { if (reduced.matches) animation.current?.cancel(); };
    reduced.addEventListener('change', stopMotion);
    return () => { observer.disconnect(); reduced.removeEventListener('change', stopMotion); };
  }, [selected]);
  useLayoutEffect(() => () => animation.current?.cancel(), []);
  return { navRef, indicatorRef };
}
