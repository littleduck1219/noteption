export function nextRegion<T extends {contains(node:Node|null):boolean}>(regions:T[],active:Node|null,reverse?:boolean):T|null;
