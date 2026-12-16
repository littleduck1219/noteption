import React from 'react';

/** Shared 24-unit silhouettes: rounded contours and one optical stroke weight. */
export function Icon({ name, size = 16 }: { name: string; size?: number }) {
  const paths: Record<string, React.ReactNode> = {
    settings: <><path d="M12 2.7C12.71 2.7 13.53 3.55 14.12 4.08C14.71 4.6 14.94 5.5 15.55 5.85C16.16 6.2 17.05 5.95 17.8 6.2C18.55 6.45 19.7 6.74 20.05 7.35C20.41 7.96 20.08 9.1 19.92 9.88C19.76 10.65 19.1 11.29 19.1 12C19.1 12.71 19.76 13.35 19.92 14.12C20.08 14.9 20.41 16.04 20.05 16.65C19.7 17.26 18.55 17.55 17.8 17.8C17.05 18.05 16.16 17.8 15.55 18.15C14.94 18.5 14.71 19.4 14.12 19.92C13.53 20.45 12.71 21.3 12 21.3C11.29 21.3 10.47 20.45 9.88 19.92C9.29 19.4 9.06 18.5 8.45 18.15C7.84 17.8 6.95 18.05 6.2 17.8C5.45 17.55 4.3 17.26 3.95 16.65C3.59 16.04 3.92 14.9 4.08 14.12C4.24 13.35 4.9 12.71 4.9 12C4.9 11.29 4.24 10.65 4.08 9.88C3.92 9.1 3.59 7.96 3.95 7.35C4.3 6.74 5.45 6.45 6.2 6.2C6.95 5.95 7.84 6.2 8.45 5.85C9.06 5.5 9.29 4.6 9.88 4.08C10.47 3.55 11.29 2.7 12 2.7Z"/><circle cx="12" cy="12" r="2.8"/></>,
    monitor: <><rect x="3" y="4" width="18" height="13" rx="3.5"/><path d="M12 17v4M8.5 21h7"/></>,
    sun: <><circle cx="12" cy="12" r="4"/><path d="M12 2.5v1.5M12 20v1.5M2.5 12H4M20 12h1.5M5.3 5.3l1.1 1.1M17.6 17.6l1.1 1.1M5.3 18.7l1.1-1.1M17.6 6.4l1.1-1.1"/></>,
    moon: <path d="M20.1 13.7a.6.6 0 0 0-.8-.6A7.5 7.5 0 0 1 10.9 4a.6.6 0 0 0-.7-.8 8.5 8.5 0 1 0 9.9 10.5Z"/>,
    sheet: <><path d="M14 3H7a3 3 0 0 0-3 3v12a3 3 0 0 0 3 3h10a3 3 0 0 0 3-3V9a2 2 0 0 0-.6-1.4l-4-4A2 2 0 0 0 14 3Z"/><path d="M14 3.5V7a2 2 0 0 0 2 2h3.5M8 13h8M8 17h5"/></>,
    vault: <><rect x="4" y="3" width="16" height="18" rx="4"/><circle cx="12" cy="12" r="4"/><path d="M12 9v6M9 12h6"/></>,
    close: <path d="m6.5 6.5 11 11M17.5 6.5l-11 11"/>,
    plus: <path d="M12 5.5v13M5.5 12h13"/>,
    folder: <path d="M3 8V6a3 3 0 0 1 3-3h2.3a3 3 0 0 1 2.1.9l1.2 1.2a3 3 0 0 0 2.1.9H18a3 3 0 0 1 3 3v9a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V8Z"/>,
    link: <><path d="m9 15 6-6M8.5 16.5l-1 1a4.2 4.2 0 0 1-6-6l4-4a4.2 4.2 0 0 1 6 0M15.5 7.5l1-1a4.2 4.2 0 0 1 6 6l-4 4a4.2 4.2 0 0 1-6 0" transform="translate(1.2 .7) scale(.9)"/></>,
    book: <><path d="M12 6C9.7 3.9 6.3 3.3 3 4.1v15c3.3-.8 6.7-.2 9 1.9 2.3-2.1 5.7-2.7 9-1.9v-15C17.7 3.3 14.3 3.9 12 6Z"/><path d="M12 6v15"/></>,
    grid: <><circle cx="6.5" cy="6.5" r="3.25"/><circle cx="17.5" cy="6.5" r="3.25"/><circle cx="6.5" cy="17.5" r="3.25"/><circle cx="17.5" cy="17.5" r="3.25"/></>,
    search: <><circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.2 15.2 5.3 5.3"/></>,
    refresh: <><path d="M20 8a8 8 0 1 0 .2 7.7M20 3.5V7a1 1 0 0 1-1 1h-3.5"/></>,
    check: <path d="m5.5 12 3.2 3.5a.8.8 0 0 0 1.2 0l8.6-9"/>,
    arrow: <><path d="M4.5 12h15"/><path d="m14 6.5 4.8 4.8a1 1 0 0 1 0 1.4L14 17.5"/></>,
    'panel-open': <><rect x="3" y="4" width="18" height="16" rx="3.5"/><path d="M8.5 4v16m4-10.5 1.8 1.8a1 1 0 0 1 0 1.4l-1.8 1.8"/></>,
    'panel-close': <><rect x="3" y="4" width="18" height="16" rx="3.5"/><path d="M8.5 4v16m7-10.5-1.8 1.8a1 1 0 0 0 0 1.4l1.8 1.8"/></>,
    chevron: <path d="m9 6 5.3 5.3a1 1 0 0 1 0 1.4L9 18"/>,
  };
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name] || paths.folder}</svg>;
}
