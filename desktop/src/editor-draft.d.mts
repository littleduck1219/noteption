import type { Note, Links } from './library-types';
export type EditorDraft = { version: number; stale?: boolean; note: Note; content: string; links: Links | null; ids: string[] };
export function loadDraft(storage?: Storage): EditorDraft | null;
export function saveDraft(value: Omit<EditorDraft, 'version'>, storage?: Storage): void;
export function clearDraft(storage?: Storage): void;

export function preserveDraft(value: Omit<EditorDraft, 'version'>, storage?: Storage): void;

export function loadPreservedDraft(storage?: Storage): EditorDraft | null;
