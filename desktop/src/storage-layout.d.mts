export function at(base:string,name:string):string;
export function changeContentRoot<T extends {contentRoot:string;projectsRoot:string;indexPath:string;cheatsheetsRoot:string;cheatsheetsSeparate:boolean}>(storage:T,base:string):T;
export function layoutErrors(storage:{contentRoot:string;projectsRoot:string;indexPath:string;cheatsheetsRoot:string;indexEnabled:boolean}|null):Record<string,string>;
export function nestPaths<T extends {detail?:string;children?:T[]}>(nodes:T[],root:string):T[];
export function layoutState(options:{invalid?:boolean;changed?:boolean;current:string;previous?:string;availability?:string;pending?:boolean}):'invalid'|'adding'|'unknown'|'unavailable'|'connected'|'missing';
