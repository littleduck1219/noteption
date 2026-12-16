import type { Entry, DocKey } from './library-types';
export const wikiLinks: import('unified').Plugin<[], import('mdast').Root>;
export function displayMarkdown(content: string): string;
export function resolveNoteLink(entries: Entry[], current: DocKey, href: string): Entry | null;

export function noteLinkResult(entries: Entry[], current: DocKey, href: string): { entry: Entry; count: number; reason?: undefined } | { entry: null; reason: 'missing' | 'ambiguous'; count: number };

export function runbookNeedsReview(relative: string, content: string): boolean;
