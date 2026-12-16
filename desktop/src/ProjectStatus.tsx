import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Text } from '@astryxdesign/core/Text';
import { VStack } from '@astryxdesign/core/VStack';
import { useFloatingMotion } from './useFloatingMotion';

/** Status stays in its row; its explanation escapes the row's clipping ancestors. */
export default function ProjectStatus({ label, detail, warning = false, health }: {
  label: string; detail: string; warning?: boolean;
  health?: { kind: 'docs' | 'source'; available: boolean };
}) {
  const id = React.useId();
  const trigger = useRef<HTMLSpanElement>(null);
  const tooltip = useRef<HTMLElement>(null);
  const leaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [position, setPosition] = useState({ left: 0, top: 0, ready: false });
  const open = (hovered || focused) && !dismissed;
  const present = useFloatingMotion(open, tooltip);
  const host = trigger.current?.closest('[data-astryx-theme]');
  const clearLeave = () => { if (leaveTimer.current) clearTimeout(leaveTimer.current); };
  function enter() { clearLeave(); setHovered(true); setDismissed(false); }
  function leave() { clearLeave(); leaveTimer.current = setTimeout(() => setHovered(false), 120); }
  function dismiss() { clearLeave(); setHovered(false); setDismissed(true); }

  useEffect(() => () => clearLeave(), []);
  useEffect(() => {
    if (!open) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); dismiss(); }
    };
    const pointer = (event: PointerEvent) => {
      if (!tooltip.current?.contains(event.target as Node)) dismiss();
    };
    document.addEventListener('keydown', escape, true);
    document.addEventListener('pointerdown', pointer, true);
    return () => {
      document.removeEventListener('keydown', escape, true);
      document.removeEventListener('pointerdown', pointer, true);
    };
  }, [open]);
  useLayoutEffect(() => {
    if (!present || !open || !tooltip.current || !trigger.current) return;
    const el = tooltip.current;
    const update = () => {
      const anchor = trigger.current?.getBoundingClientRect();
      if (!anchor) return;
      const workspace = trigger.current?.closest('.project-workspace')?.getBoundingClientRect();
      if (anchor.bottom < Math.max(0, workspace?.top ?? 0) || anchor.top > Math.min(innerHeight, workspace?.bottom ?? innerHeight)) { dismiss(); return; }
      const styles = getComputedStyle(el);
      const gap = parseFloat(styles.getPropertyValue('--status-tooltip-gap'));
      const inset = parseFloat(styles.getPropertyValue('--status-tooltip-inset'));
      const width = el.offsetWidth, height = el.offsetHeight;
      const top = anchor.bottom + gap + height <= innerHeight - inset
        ? anchor.bottom + gap : anchor.top - gap - height;
      setPosition({
        left: Math.max(inset, Math.min(anchor.left, innerWidth - width - inset)),
        top: Math.max(inset, Math.min(top, innerHeight - height - inset)), ready: true,
      });
    };
    const scroll = (event: Event) => { if (!el.contains(event.target as Node)) update(); };
    const stop = (event: Event) => event.stopPropagation();
    el.addEventListener('pointerenter', enter); el.addEventListener('pointerleave', leave);
    el.addEventListener('click', stop); el.addEventListener('pointerdown', stop);
    const observer = new ResizeObserver(update); observer.observe(el); observer.observe(trigger.current);
    window.addEventListener('resize', update); document.addEventListener('scroll', scroll, true); update();
    return () => {
      el.removeEventListener('pointerenter', enter); el.removeEventListener('pointerleave', leave);
      el.removeEventListener('click', stop); el.removeEventListener('pointerdown', stop);
      window.removeEventListener('resize', update); document.removeEventListener('scroll', scroll, true); observer.disconnect();
    };
  }, [open, present, detail]);

  return <>
    <Text as="span" ref={trigger} className={`project-status status-tooltip${warning ? ' missing' : ''}${health ? ` project-health health-${health.kind} health-${health.available ? 'available' : 'unavailable'}` : ''}`} tabIndex={0}
      aria-describedby={open ? `${id}-tooltip` : `${id}-description`}
      onPointerEnter={enter} onPointerLeave={leave}
      onFocus={() => { setFocused(true); setDismissed(false); }} onBlur={() => setFocused(false)}>
      {label}<Text as="span" id={`${id}-description`} className="project-status-description">{detail}</Text>
    </Text>
    {present && host && createPortal(<VStack as="span" ref={tooltip} id={`${id}-tooltip`} role="tooltip" className="project-status-tooltip" aria-hidden={!open || undefined} inert={!open || undefined}
      style={{ left: position.left, top: position.top, visibility: position.ready ? 'visible' : 'hidden' }}>
      <Text type="supporting">{detail}</Text>
    </VStack>, host)}
  </>;
}
