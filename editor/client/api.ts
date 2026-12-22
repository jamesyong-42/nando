/** The editor's requests to the server on this computer (editor/server/api.ts). */
import type { Comment, Draft } from '../lib/comment-schema.ts';
import type { ProjectDoc } from '../lib/document.ts';
import type { DataName } from '../lib/gallery.ts';
import type { MediaKind } from '../lib/names.ts';
import type { Settings, Status } from '../server/publish.ts';
import type { Listed } from '../server/store.ts';

const token = document.querySelector<HTMLMetaElement>('meta[name="edit-token"]')?.content ?? '';
const BASE = '/__edit/api/';

/** The server's refusal, in words for the person editing. */
export class Failed extends Error {}

async function ask(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set('x-edit-token', token);
  const response = await fetch(BASE + path, { ...init, headers });
  if (!response.ok) {
    let reason = `The editor's server answered ${response.status}.`;
    try {
      const told = (await response.json()) as { error?: string };
      if (told.error) reason = told.error;
    } catch {
      // Not JSON: keep the status.
    }
    throw new Failed(reason);
  }
  return response;
}

const sent = (method: string, value: unknown): RequestInit => ({
  method,
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(value),
});

export type { Listed, Settings, Status };

export const api = {
  async site() {
    return (await (await ask('site')).json()) as { projects: Listed[] };
  },
  async project(slug: string) {
    return (await (await ask(`projects/${slug}`)).json()) as ProjectDoc;
  },
  async save(slug: string, doc: ProjectDoc) {
    return (await (await ask(`projects/${slug}`, sent('PUT', doc))).json()) as { changed: boolean };
  },
  async data(name: DataName) {
    return (await (await ask(`data/${name}`)).json()) as unknown;
  },
  async saveData(name: DataName, value: unknown) {
    return (await (await ask(`data/${name}`, sent('PUT', value))).json()) as { changed: boolean };
  },
  async create(slug: string, title: string) {
    await ask('projects', sent('POST', { slug, title }));
  },
  async remove(slug: string) {
    await ask(`projects/${slug}`, { method: 'DELETE' });
  },
  async reorder(slugs: readonly string[]) {
    await ask('order', sent('PUT', { slugs }));
  },
  async upload(slug: string, kind: MediaKind, name: string, bytes: Blob) {
    const query = new URLSearchParams({ kind, name });
    const response = await ask(`media/${slug}?${query}`, { method: 'POST', body: bytes });
    return ((await response.json()) as { path: string }).path;
  },
  /** Files one of a page's videos again as another kind, and gives the copy's path. */
  async refile(slug: string, path: string, kind: MediaKind) {
    const response = await ask(`refile/${slug}`, sent('POST', { path, kind }));
    return ((await response.json()) as { path: string }).path;
  },
  async recordImages(entries: Record<string, unknown>) {
    await ask('images', sent('POST', entries));
  },
  async comments() {
    return ((await (await ask('comments')).json()) as { comments: Comment[] }).comments;
  },
  async addComment(draft: Draft) {
    return (await (await ask('comments', sent('POST', draft))).json()) as Comment;
  },
  async saveComment(id: number, draft: Draft) {
    return (await (await ask(`comments/${id}`, sent('PUT', draft))).json()) as Comment;
  },
  async setCommentStatus(id: number, status: Comment['status']) {
    return (await (await ask(`comments/${id}/status`, sent('PUT', { status }))).json()) as Comment;
  },
  /** Adds a word to a comment's thread; on a comment that is done, that opens it again. */
  async sayOnComment(id: number, text: string) {
    return (await (await ask(`comments/${id}/messages`, sent('POST', { text }))).json()) as Comment;
  },
  async removeComment(id: number) {
    await ask(`comments/${id}`, { method: 'DELETE' });
  },
  /** A comment's account in words, for whoever is to act on it; without a number, every open one's. */
  async commentText(id?: number) {
    const path = id === undefined ? 'comments/text' : `comments/${id}/text`;
    return ((await (await ask(path)).json()) as { text: string }).text;
  },
  async status() {
    return (await (await ask('status')).json()) as Status & { publishing: boolean };
  },
  async settings(settings: Settings) {
    return (await (await ask('settings', sent('PUT', settings))).json()) as Settings;
  },
  /** Publishes, handing on each line of the account as it comes. Resolves to how it ended. */
  async publish(allowOther: boolean, onLine: (line: string) => void) {
    const response = await ask('publish', sent('POST', { allowOther }));
    const reader = response.body?.pipeThrough(new TextDecoderStream()).getReader();
    let pending = '';
    let outcome = 'failed' as 'live' | 'sent' | 'kept' | 'failed';
    const take = (line: string) => {
      if (line.startsWith('::')) outcome = line.slice(2) as typeof outcome;
      else if (line) onLine(line);
    };
    while (reader) {
      const { done, value } = await reader.read();
      if (done) break;
      pending += value;
      const lines = pending.split('\n');
      pending = lines.pop() ?? '';
      lines.forEach(take);
    }
    take(pending);
    return outcome;
  },
};
