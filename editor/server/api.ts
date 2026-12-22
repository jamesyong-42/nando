/**
 * The editor's requests, answered by the dev server on this computer. Nothing here is
 * ever part of the built site.
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { Comments } from './comments.ts';
import { fileMedia, refile } from './media.ts';
import { publish, status, writeSettings } from './publish.ts';
import { Refused, Store } from './store.ts';
import type { MediaKind } from '../lib/names.ts';

export const API = '/__edit/api/';

const KINDS: readonly string[] = ['image', 'poster', 'clip', 'film', 'preview'];
const isKind = (value: string | null): value is MediaKind =>
  value !== null && KINDS.includes(value);

async function body(request: IncomingMessage, limit: number): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    const part = chunk as Buffer;
    size += part.byteLength;
    if (size > limit) throw new Refused('That is too large.', 413);
    chunks.push(part);
  }
  return Buffer.concat(chunks);
}

async function json(request: IncomingMessage): Promise<unknown> {
  try {
    return JSON.parse((await body(request, 4 * 1024 * 1024)).toString('utf8')) as unknown;
  } catch (error) {
    if (error instanceof Refused) throw error;
    throw new Refused('The request is not JSON.', 400);
  }
}

const text = (value: unknown) => (typeof value === 'string' ? value : '');

function field(value: unknown, key: string): unknown {
  return typeof value === 'object' && value !== null
    ? (value as Record<string, unknown>)[key]
    : undefined;
}

/**
 * Only the editor's own pages may ask: not another site open in the browser. They are
 * this computer's, or, when the editor is reached from outside (`publicHost`, behind the
 * door in door.ts), that address's over https.
 */
export function allowed(request: IncomingMessage, token: string, publicHost?: string): boolean {
  const host = request.headers.host ?? '';
  const local = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host);
  const outside = publicHost !== undefined && host === publicHost;
  if (!local && !outside) return false;
  const origin = request.headers.origin;
  if (origin !== undefined && origin !== `${outside ? 'https' : 'http'}://${host}`) return false;
  return request.headers['x-edit-token'] === token;
}

export interface ApiOptions {
  root: string;
  token: string;
  /** The address the editor is reached at from outside, if it is (see door.ts). */
  publicHost?: string | undefined;
  /** Called before the editor writes: the page reloads that follow are its own. */
  writing: () => void;
}

export function createApi({ root, token, writing, publicHost }: ApiOptions) {
  const store = new Store(root);
  const comments = new Comments(root);
  let publishing = false;

  async function answer(request: IncomingMessage, response: ServerResponse, url: URL) {
    const method = request.method ?? 'GET';
    const parts = url.pathname.slice(API.length).split('/').filter(Boolean).map(decodeURIComponent);
    const [first = '', second, third] = parts;
    const send = (value: unknown, code = 200) => {
      response.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      response.end(JSON.stringify(value));
    };

    if (first === 'site' && method === 'GET') {
      send({ projects: await store.list() });
    } else if (first === 'projects' && second === undefined && method === 'POST') {
      const asked = await json(request);
      const slug = text(field(asked, 'slug'));
      writing();
      await store.create(slug, text(field(asked, 'title')));
      send({ slug }, 201);
    } else if (first === 'projects' && second !== undefined && method === 'GET') {
      send(await store.read(second));
    } else if (first === 'projects' && second !== undefined && method === 'PUT') {
      const doc = await json(request);
      writing();
      send({ changed: await store.write(second, doc) });
    } else if (first === 'projects' && second !== undefined && method === 'DELETE') {
      writing();
      await store.remove(second);
      send({});
    } else if (first === 'data' && second !== undefined && method === 'GET') {
      send(await store.readData(second));
    } else if (first === 'data' && second !== undefined && method === 'PUT') {
      const value = await json(request);
      writing();
      send({ changed: await store.writeData(second, value) });
    } else if (first === 'order' && method === 'PUT') {
      const slugs = field(await json(request), 'slugs');
      if (!Array.isArray(slugs)) throw new Refused('The order must be a list of pages.', 400);
      writing();
      await store.reorder(slugs.map(String));
      send({});
    } else if (first === 'media' && second !== undefined && method === 'POST') {
      const kind = url.searchParams.get('kind');
      if (!isKind(kind)) throw new Refused('What kind of file is it?', 400);
      writing();
      const name = url.searchParams.get('name') ?? '';
      send({ path: await fileMedia(root, second, kind, name, request) });
    } else if (first === 'refile' && second !== undefined && method === 'POST') {
      const asked = await json(request);
      const kind = text(field(asked, 'kind'));
      if (!isKind(kind)) throw new Refused('What kind of file is it?', 400);
      writing();
      send({ path: await refile(root, second, text(field(asked, 'path')), kind) });
    } else if (first === 'images' && method === 'POST') {
      const entries = await json(request);
      if (typeof entries !== 'object' || entries === null) throw new Refused('No pictures.', 400);
      writing();
      await store.recordImages(entries as Record<string, unknown>);
      send({});
    } else if (first === 'comments' && second === undefined && method === 'GET') {
      send({ comments: await comments.list() });
    } else if (first === 'comments' && second === undefined && method === 'POST') {
      send(await comments.create(await json(request)), 201);
    } else if (first === 'comments' && second === 'text' && method === 'GET') {
      send({ text: await comments.openText() });
    } else if (
      first === 'comments' &&
      second !== undefined &&
      third === 'text' &&
      method === 'GET'
    ) {
      send({ text: await comments.text(await comments.read(Number(second))) });
    } else if (
      first === 'comments' &&
      second !== undefined &&
      third === 'status' &&
      method === 'PUT'
    ) {
      const status = field(await json(request), 'status');
      if (status !== 'open' && status !== 'done') throw new Refused('Open, or done?', 400);
      send(await comments.setStatus(Number(second), status));
    } else if (
      first === 'comments' &&
      second !== undefined &&
      third === 'messages' &&
      method === 'POST'
    ) {
      // What the editor's page sends is the person's word; the agent's comes by `pnpm comments`.
      send(await comments.say(Number(second), text(field(await json(request), 'text')), 'person'));
    } else if (first === 'comments' && second !== undefined && method === 'PUT') {
      send(await comments.update(Number(second), await json(request)));
    } else if (first === 'comments' && second !== undefined && method === 'DELETE') {
      await comments.remove(Number(second));
      send({});
    } else if (first === 'status' && method === 'GET') {
      send({ ...(await status(root)), publishing });
    } else if (first === 'settings' && method === 'PUT') {
      send(await writeSettings(root, await json(request)));
    } else if (first === 'publish' && method === 'POST') {
      if (publishing) throw new Refused('A publish is already under way.', 409);
      const asked = await json(request);
      publishing = true;
      response.writeHead(200, {
        'content-type': 'text/plain; charset=utf-8',
        'cache-control': 'no-store',
        'x-accel-buffering': 'no',
      });
      // A line now and then while a step is quiet (the repository at work): a tunnel
      // drops an answer that says nothing for too long. The editor skips empty lines.
      const beat = setInterval(() => response.write('\n'), 15_000);
      try {
        writing();
        const outcome = await publish(
          root,
          store,
          { allowOther: field(asked, 'allowOther') === true },
          (line) => {
            writing();
            response.write(line + '\n');
          },
        );
        const ended = outcome.live ? 'live' : outcome.sent ? 'sent' : 'kept';
        response.end(`::${outcome.ok ? ended : 'failed'}\n`);
      } catch (error) {
        response.end(`✗ ${error instanceof Error ? error.message : String(error)}\n::failed\n`);
      } finally {
        clearInterval(beat);
        publishing = false;
      }
    } else {
      send({ error: 'No such request.' }, 404);
    }
  }

  return (request: IncomingMessage, response: ServerResponse) => {
    const url = new URL(request.url ?? '/', 'http://localhost');
    if (!allowed(request, token, publicHost)) {
      response.writeHead(403, { 'content-type': 'application/json' });
      response.end(JSON.stringify({ error: 'Only the editor on this computer may ask.' }));
      return;
    }
    answer(request, response, url).catch((error: unknown) => {
      const code = error instanceof Refused ? error.status : 500;
      const text = error instanceof Error ? error.message : String(error);
      if (response.headersSent) response.end();
      else {
        response.writeHead(code, { 'content-type': 'application/json' });
        response.end(JSON.stringify({ error: text }));
      }
    });
  };
}
