import assert from 'node:assert/strict';
import { documentLocation } from '../src/library-display.mjs';

assert.equal(documentLocation('Git 되돌리기', 'Git 되돌리기.md'), '');
assert.equal(documentLocation('배포', '운영/서버/배포.md'), '운영/서버');
assert.equal(documentLocation('사용자 제목', '운영/다른 파일.md'), '운영/다른 파일.md');
assert.equal(documentLocation('사용자 제목', '실제 파일.md'), '실제 파일.md');
assert.equal(documentLocation('Release', 'release.md'), 'release.md');
console.log('library document location tests passed');
