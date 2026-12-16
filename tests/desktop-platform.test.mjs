import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
test('Linux packaging retains native decorations and macOS retains overlay',()=>{
 const base=JSON.parse(fs.readFileSync('desktop/src-tauri/tauri.conf.json'));
 const mac=JSON.parse(fs.readFileSync('desktop/src-tauri/tauri.macos.conf.json'));
 assert.deepEqual(base.bundle.targets,['deb','appimage']);
 assert.equal(base.app.windows[0].titleBarStyle,undefined);
 assert.equal(mac.app.windows[0].titleBarStyle,'Overlay');
 assert.equal(mac.app.windows[0].minWidth,base.app.windows[0].minWidth);
 assert.deepEqual(mac.bundle.targets,['app']);
});
