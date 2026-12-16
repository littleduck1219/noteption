export type Locale = 'en' | 'ko';
export const LOCALE_KEY: string;
export function readLocale(storage: { getItem(key:string):string|null } | null): Locale;
export function getLocale(): Locale;
export function subscribeLocale(listener:()=>void): ()=>void;
export function setLocale(locale:Locale, storage?:{setItem(key:string,value:string):void}|null):boolean;
export function t(source:string,...values:unknown[]):string;
export function message(value:unknown):string;
