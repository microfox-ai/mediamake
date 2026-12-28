import type { BrowseView, ChangeView, DocumentView, DraftView, NoteView, ProjectSummary, ProjectView, SuggestionView } from '@/lib/writepad/view';

/** Writepad's routes (/api/writepad), as its pages call them. A refusal is thrown with the route's own words. */
async function call<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const res = await fetch(`/api/writepad${path}`, {
    method,
    ...(body !== undefined && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error ?? `Something went wrong (${res.status}). Try again.`);
  return json as T;
}

const query = (values: Record<string, string | undefined>) => {
  const q = new URLSearchParams(Object.entries(values).filter((pair): pair is [string, string] => !!pair[1])).toString();
  return q ? `?${q}` : '';
};

export const writepadApi = {
  projects: () => call<{ repos: ProjectView[] }>('/repos').then(r => r.repos),
  project: (id: string) => call<ProjectSummary>(`/repos/${id}/summary`),
  files: (id: string, draft?: string) => call<BrowseView>(`/repos/${id}/browse${query({ draft })}`),
  document: (id: string, path: string, draft?: string) => call<DocumentView>(`/repos/${id}/document${query({ draft, path })}`),
  drafts: (id: string) => call<{ drafts: DraftView[] }>(`/repos/${id}/drafts`).then(r => r.drafts),
  notes: (id: string, state: string) => call<{ issues: NoteView[] }>(`/repos/${id}/issues${query({ state })}`).then(r => r.issues),
  note: (id: string, number: number) => call<NoteView>(`/repos/${id}/issues/${number}`),
  addNote: (id: string, title: string, body: string) => call<NoteView>(`/repos/${id}/issues`, 'POST', { title, body }),
  onNote: (id: string, number: number, action: string, body?: string) => call<NoteView>(`/repos/${id}/issues/${number}`, 'PATCH', { action, body }),
  suggestions: (id: string, state: string) => call<{ pulls: SuggestionView[] }>(`/repos/${id}/pulls${query({ state })}`).then(r => r.pulls),
  suggestion: (id: string, number: number) => call<SuggestionView>(`/repos/${id}/pulls/${number}`),
  changes: (id: string, number: number) => call<{ changes: ChangeView[]; more: number }>(`/repos/${id}/pulls/${number}/changes`),
  suggest: (id: string, head: string, title: string, body: string) => call<SuggestionView>(`/repos/${id}/pulls`, 'POST', { head, title, body }),
  onSuggestion: (id: string, number: number, action: string, body?: string) => call<SuggestionView>(`/repos/${id}/pulls/${number}`, 'PATCH', { action, body }),
};
