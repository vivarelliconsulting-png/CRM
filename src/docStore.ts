// Document bytes live on the office server (data/files); metadata is a synced collection like the rest.
import { api } from './api.ts';

export const putFile = (id: string, blob: Blob) => api(`/api/files/${id}`, { method: 'PUT', raw: blob, type: blob.type || 'application/octet-stream' });
export const deleteFile = (id: string) => api(`/api/files/${id}`, { method: 'DELETE' });

/** Opens a stored file in a new tab: images, PDFs and text preview in the browser, the rest downloads. */
export function openFile(id: string, name: string, type: string) {
  const previewable = /^(image\/(png|jpe?g|gif|webp)|application\/pdf|text\/plain)/.test(type);
  window.open(`/api/files/${id}?name=${encodeURIComponent(name)}${previewable ? '' : '&download'}`, '_blank', 'noopener');
}

export const MAX_FILE_BYTES = 25 * 1024 * 1024;
