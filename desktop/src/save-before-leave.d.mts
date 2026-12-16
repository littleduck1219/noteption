export function saveBeforeLeave(options:{bodyDirty:boolean;relationsDirty:boolean;saveBody:()=>Promise<boolean>;saveRelations:()=>Promise<boolean>;afterSave?:()=>void}):Promise<boolean>;
