import assert from 'node:assert/strict';
import type { Doc } from './logic.ts';
import { docsInside, folderAndInside, folderPath, removeFolder, validParents, type DocFolder } from './folders.ts';

const f = (id: string, parentId = ''): DocFolder => ({ id, name: id, parentId, color: '#2067b0' });
const doc = (id: string, folderId?: string): Doc => ({ id, name: id, type: '', size: 0, ownerType: 'client', ownerId: 'c1', createdAt: 0, folderId });
const folders = [f('contratti'), f('2026', 'contratti'), f('firmati', '2026'), f('fatture')];

assert.deepEqual(folderPath(folders, 'firmati').map(x => x.id), ['contratti', '2026', 'firmati']);
assert.deepEqual(folderPath(folders, ''), []);
assert.deepEqual(folderPath([f('a', 'b'), f('b', 'a')], 'a').map(x => x.id), ['b', 'a'], 'a loop does not hang');
assert.deepEqual([...folderAndInside(folders, 'contratti')].sort(), ['2026', 'contratti', 'firmati']);
assert.deepEqual(validParents(folders, 'contratti').map(x => x.id), ['fatture'], 'never into itself or its subfolders');

const docs = [doc('d1', '2026'), doc('d2', 'firmati'), doc('d3'), doc('d4', 'fatture')];
assert.equal(docsInside(folders, docs, 'contratti'), 2);

// Deleting a folder moves its files and subfolders up one level.
const r = removeFolder(folders, docs, '2026');
assert.deepEqual(r.folders.map(x => [x.id, x.parentId]), [['contratti', ''], ['firmati', 'contratti'], ['fatture', '']]);
assert.deepEqual(r.movedDocs.map(d => [d.id, d.folderId]), [['d1', 'contratti']]);

console.log('folders: all checks passed');
