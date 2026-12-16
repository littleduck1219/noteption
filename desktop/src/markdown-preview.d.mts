export type MarkdownBlock = {content: string; raw: boolean; offset: number};
export function markdownBlocks(content: string, limit?: number, lineLimit?: number): MarkdownBlock[];
export function markdownDefinitions(content: string): string;
export function headingSlug(value: string): string;
export function scheduleMarkdownBlocks(count: number, ready: (count: number) => void, schedule?: (callback: () => void) => any, cancel?: (handle: any) => void, initial?: number): () => void;

export function nextHeadingId(counts: Record<string, number>, slug: string): string;

export function markdownBlockKeys(blocks: {content: string}[]): string[];
export function markdownBlockReady(index: number, scheduledCount: number, preparedCounts: string | undefined, counts: Record<string, number>): boolean;
