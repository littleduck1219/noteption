import {test} from 'node:test';
import assert from 'node:assert/strict';
import {changeContentRoot,layoutErrors} from '../desktop/src/storage-layout.mjs';
const base={contentRoot:'Notes',projectsRoot:'Custom/Work',indexPath:'Custom/My index.md',cheatsheetsRoot:'Notes/Cheatsheets',cheatsheetsSeparate:false,indexEnabled:true};
test('changing base preserves custom project and index paths',()=>assert.deepEqual(changeContentRoot(base,'Knowledge'),{...base,contentRoot:'Knowledge',cheatsheetsRoot:'Knowledge/Cheatsheets'}));
test('default derived paths follow base',()=>assert.equal(changeContentRoot({...base,projectsRoot:'Notes/Projects'},'.').projectsRoot,'Projects'));
test('blank, traversal, absolute project and invalid index paths rejected',()=>{for(const projectsRoot of ['','../escape','/external','a/../b'])assert.ok(layoutErrors({...base,projectsRoot}).projectsRoot);assert.ok(layoutErrors({...base,indexPath:'not-markdown'}).indexPath);});
import {nestPaths} from '../desktop/src/storage-layout.mjs';
test('hierarchy follows actual ancestor paths including external siblings',()=>{
 const tree=nestPaths([{id:'content',detail:'Notes'},{id:'projects',detail:'Notes/Projects'},{id:'index',detail:'Notes/Projects/index.md'},{id:'external',detail:'/Other/Cheats'}],'/Vault');
 assert.deepEqual(tree.map(n=>n.id),['content','external']);assert.equal(tree[0].children[0].children[0].id,'index');
});
