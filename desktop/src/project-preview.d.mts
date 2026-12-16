export function slugError(value: string): string;
export const DIFF_WORK_LIMIT: number;
export function lineDiff(before: string, after: string): { coarse?: boolean; work?: number; before: { text: string; changed: boolean }[]; after: { text: string; changed: boolean }[] };

export function shortenProjectPath(path: string, project: { wikiRoot: string; projectPath: string; storageRoot: string }, translate?: (value: string) => string): string;
