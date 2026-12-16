import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const instructionPaths=Object.freeze(['AGENTS.md','CLAUDE.md','CODEX.md','.noteption/CODEX.md','.ai-os/CODEX.md']);

/** Fixed root-entry metadata only: no contents, recursion or symlink traversal. */
export function rootInstructionFiles(cwd=process.cwd(),home=os.homedir()) {
  let root,homeRoot;
  try{root=fs.realpathSync(cwd);}catch{return null;}
  try{homeRoot=fs.realpathSync(home);}catch{return null;}
  if(root===path.parse(root).root||root===homeRoot)return null;
  try{if(!fs.lstatSync(root).isDirectory())return null;}catch{return null;}
  const value={root,found:[],absent:[],unknown:[]};
  for(const relative of instructionPaths){
    let current=root,state='found';
    // An unavailable or replaced root cannot establish child-file absence.
    try{
      if(!fs.lstatSync(root).isDirectory()||fs.realpathSync(root)!==root){value.unknown.push(relative);continue;}
    }catch{value.unknown.push(relative);continue;}
    try{
      const pieces=relative.split('/');
      for(let i=0;i<pieces.length;i++){
        current=path.join(current,pieces[i]);const stat=fs.lstatSync(current);
        if(stat.isSymbolicLink()){state='unknown';break;}
        if(i<pieces.length-1){if(!stat.isDirectory()){state='absent';break;}}
        else if(!stat.isFile())state='unknown';
      }
    }catch(error){state=['ENOENT','ENOTDIR'].includes(error.code)?'absent':'unknown';}
    value[state].push(relative);
  }
  return value;
}

/** Does not claim that absent root entries imply absent nested scope rules. */
export function formatRootInstructions(value) {
  if(!value)return '';
  const group=key=>instructionPaths.filter(name=>value[key]?.includes(name)).join(', ')||'none';
  return `Root instruction snapshot: found: ${group('found')}; absent: ${group('absent')}; unknown: ${group('unknown')}. Read applicable found files; check unknowns; nested rules may exist.`;
}
