// Backups are made and restored by the server (administrators only). The file format is the same as the
// browser-only version, so a backup taken before the switch can be loaded here.
import { api } from './api.ts';
import { parseBackup } from './logic.ts';

export function exportBackup() {
  window.location.href = '/api/admin/backup';
}

/** Checks the file in the browser first, then sends it; the server converts old formats and every tab reloads. */
export async function importBackup(file: File) {
  const text = await file.text();
  parseBackup(text); // clear message for the user before uploading a wrong file
  await api('/api/admin/restore', { method: 'POST', raw: text, type: 'application/json' });
  location.reload();
}

/** A full backup kept on the server: "giornaliero-…", "prima-del-ripristino-…" or "manuale-…". */
export interface ServerCopy { name: string; size: number }
export const listCopies = () => api<ServerCopy[]>('/api/admin/backups');
export const makeCopy = () => api<{ name: string }>('/api/admin/backups', { method: 'POST' });
export const downloadCopy = (name: string) => (window.location.href = `/api/admin/backups/${encodeURIComponent(name)}`);
export async function restoreCopy(name: string) {
  await api(`/api/admin/backups/${encodeURIComponent(name)}/restore`, { method: 'POST' });
  location.reload();
}

export interface LogLine { at: number; user: string; action: string; collection: string; id: string; label: string }
export const fetchLog = (q: string, before?: number) => api<LogLine[]>(`/api/admin/log?q=${encodeURIComponent(q)}${before ? `&before=${before}` : ''}`);
