import { api } from './api';

const b64ToBlob = (b64: string) => { const bin = atob(b64); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new Blob([u], { type: 'application/zip' }); };
const toB64 = async (file: Blob) => { const u = new Uint8Array(await file.arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };

/** Downloads the whole project as a ZIP of plain Markdown files (Git-ready). */
export async function downloadProjectZip(projectId: string): Promise<string> {
  const { filename, zipBase64 } = await api<{ filename: string; zipBase64: string }>('GET', `/api/projects/${projectId}/export`);
  const url = URL.createObjectURL(b64ToBlob(zipBase64));
  const a = document.createElement('a'); a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return filename;
}

export interface ImportOutcome { project: { id: string; name: string }; documents: number; folders: number; skipped: { name: string; reason: string }[] }

/** Creates a new project from a ZIP. Never changes an existing project. */
export async function importProjectZip(file: File, name?: string): Promise<ImportOutcome> {
  return api<ImportOutcome>('POST', '/api/projects/import', { zipBase64: await toB64(file), ...(name ? { name } : {}) });
}
