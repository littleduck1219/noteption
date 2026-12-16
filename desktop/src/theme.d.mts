export type ThemeChoice = 'system' | 'light' | 'dark';
export const THEME_KEY: string;
export function readTheme(storage: Pick<Storage,'getItem'>): ThemeChoice;
export function applyTheme(root: HTMLElement, choice: ThemeChoice, systemDark: boolean): void;
export function createNativeThemeQueue(setTheme: (theme: 'light' | 'dark' | null) => Promise<void>): (choice: ThemeChoice) => Promise<void>;
export function createThemeTransition(options: {root: HTMLElement; reduced: () => boolean; start?: (update: () => void) => {skipTransition(): void;ready: Promise<unknown>;finished: Promise<unknown>}}): (mutate: () => void) => void;
