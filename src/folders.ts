// Folders and coloured categories for the Documents page.
import type { Doc } from './logic.ts';

export interface DocFolder {
  id: string;
  name: string;
  parentId: string; // '' = top level
  color: string;
}

export interface DocCategory {
  id: string;
  name: string;
  color: string;
}

/** Dark enough to read as text on white and on their own light tint. */
export const DOC_COLORS: { value: string; name: string }[] = [
  { value: '#2067b0', name: 'Blu' },
  { value: '#0f7c80', name: 'Verde acqua' },
  { value: '#1a8442', name: 'Verde' },
  { value: '#8a6a00', name: 'Ocra' },
  { value: '#c25e00', name: 'Arancione' },
  { value: '#c9301c', name: 'Rosso' },
  { value: '#b8326e', name: 'Rosa' },
  { value: '#7a3fb0', name: 'Viola' },
  { value: '#5b6573', name: 'Grigio' },
];

/** From the top level down to `id`, inclusive; empty for the top level or a missing folder. */
export function folderPath(folders: DocFolder[], id: string): DocFolder[] {
  const byId = new Map(folders.map(f => [f.id, f]));
  const path: DocFolder[] = [];
  for (let f = byId.get(id); f && !path.includes(f); f = byId.get(f.parentId)) path.unshift(f);
  return path;
}

/** `id` and every folder inside it, at any depth. */
export function folderAndInside(folders: DocFolder[], id: string): Set<string> {
  const out = new Set([id]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const f of folders) if (out.has(f.parentId) && !out.has(f.id)) { out.add(f.id); grew = true; }
  }
  return out;
}

/** Folders `id` may be moved into: not itself nor one of its own subfolders. */
export const validParents = (folders: DocFolder[], id: string) => {
  const inside = folderAndInside(folders, id);
  return folders.filter(f => !inside.has(f.id));
};

/** Deleting a folder keeps what is in it: its files and subfolders move up to its parent. */
export function removeFolder(folders: DocFolder[], docs: Doc[], id: string): { folders: DocFolder[]; movedDocs: Doc[] } {
  const gone = folders.find(f => f.id === id);
  const parent = gone?.parentId ?? '';
  return {
    folders: folders.filter(f => f.id !== id).map(f => (f.parentId === id ? { ...f, parentId: parent } : f)),
    movedDocs: docs.filter(d => d.folderId === id).map(d => ({ ...d, folderId: parent })),
  };
}

/** Files in a folder and in everything inside it. */
export const docsInside = (folders: DocFolder[], docs: Doc[], id: string) => {
  const inside = folderAndInside(folders, id);
  return docs.filter(d => d.folderId && inside.has(d.folderId)).length;
};
