export const at = (base, name) => base === '.' ? name : `${base.replace(/\/$/, '')}/${name}`;
export function changeContentRoot(storage,base) {
 const old=storage.contentRoot;
 return {...storage,contentRoot:base,
 projectsRoot:storage.projectsRoot===at(old,'Projects')?at(base,'Projects'):storage.projectsRoot,
 indexPath:storage.indexPath===at(old,'Indexes/📕 Projects.md')?at(base,'Indexes/📕 Projects.md'):storage.indexPath,
 cheatsheetsRoot:!storage.cheatsheetsSeparate?at(base,'Cheatsheets'):storage.cheatsheetsRoot};
}
export function layoutErrors(s) {
 if(!s)return {};
 const result={};
 const relative=(value)=>!value.trim()||value.startsWith('/')||value.split(/[\\/]/).some(x=>x==='..')||value.includes('\\')||value.includes('\0');
 for(const [field,label] of [['contentRoot','문서 기본 폴더'],['projectsRoot','프로젝트 위키 위치'],['indexPath','인덱스 문서 위치']]) if(relative(s[field]))result[field]=`${label}: 저장소 안의 상대 경로를 입력하세요.`;
 if(!s.indexPath.endsWith('.md'))result.indexPath='인덱스 문서는 .md 경로여야 합니다.';
 if(!s.cheatsheetsRoot.trim()||(!s.cheatsheetsRoot.startsWith('/')&&relative(s.cheatsheetsRoot)))result.cheatsheetsRoot='치트시트 위치를 확인하세요.';
 return result;
}
export function nestPaths(nodes,root) {
 const all=nodes.map(node=>({...node,children:undefined}));
 const path=node=>node.detail?.startsWith('/')?node.detail:node.detail==='.'?root:root+'/'+node.detail;
 const roots=[];
 for(const node of all){const current=path(node);const parent=all.filter(other=>other!==node&&current?.startsWith(path(other).replace(/\/$/,'')+'/')).sort((a,b)=>path(b).length-path(a).length)[0];if(parent)(parent.children??=[]).push(node);else roots.push(node);}return roots;
}
export function layoutState({invalid=false,changed=false,current,previous,availability,pending=false}) {
 if(invalid)return 'invalid';
 if(changed)return 'adding';
 if(current!==previous)return pending?'unknown':'unavailable';
 return availability==='exists'?'connected':availability==='missing'?'missing':availability==='unavailable'?'unavailable':pending?'unknown':'unavailable';
}
