/**
 * The editor, as a part of Astro's dev server (`pnpm editor`; see the README, "The
 * editor"). It adds three things to the server and nothing to the built site:
 * - the editor's own page at `/__edit/`, which shows the site's pages in a frame;
 * - the requests that page makes to read and write the content (server/api.ts);
 * - a line in every page's head that puts a page opened with `?edit` at rest
 *   (`data-still`, src/scripts/lib/preferences.ts), for the editor to work on;
 * - a clock that can be held, in a page the editor frames: a comment is made on a frame
 *   of the running page, stopped as it is (client/comment-frame.ts).
 */
import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { fileURLToPath } from 'node:url';
import type { AstroIntegration } from 'astro';
import { API, createApi } from './server/api.ts';
import { createDoor, type DoorOptions } from './server/door.ts';

/** How long after one of the editor's writes a page reload is taken to be its doing. */
const OWN_RELOADS_MS = 10_000;

/** Runs in the head of every page, before any of the site's scripts. */
const AT_REST = `(() => {
  if (!new URLSearchParams(location.search).has('edit')) return;
  const root = document.documentElement;
  root.dataset.still = '';
  const rest = () => { delete root.dataset.gate; delete root.dataset.wash; };
  rest();
  document.addEventListener('DOMContentLoaded', rest);
})();`;

/**
 * Runs in the head of every page too, and does something only in the editor's frame:
 * the page's frames and timers go through here, so that the editor can hold them
 * (`__editHold`) and let them go on. While nothing is held they run as the browser's.
 * It has to come before the site's scripts: a timer set before it could not be held.
 */
export const HOLD = `(() => {
  let framed = false;
  try {
    framed = window.parent !== window && window.parent.location.pathname.startsWith('/__edit');
  } catch {}
  if (!framed) return;
  const real = {
    frame: window.requestAnimationFrame.bind(window),
    cancel: window.cancelAnimationFrame.bind(window),
    after: window.setTimeout.bind(window),
    clear: window.clearTimeout.bind(window),
    every: window.setInterval.bind(window),
  };
  let held = false;
  let count = 0;
  const frames = new Map();
  const asked = new Map();
  const late = new Map();
  const request = (id, callback) => {
    asked.set(id, real.frame((time) => {
      asked.delete(id);
      if (held) frames.set(id, callback);
      else callback(time);
    }));
  };
  window.requestAnimationFrame = (callback) => {
    const id = --count;
    if (held) frames.set(id, callback);
    else request(id, callback);
    return id;
  };
  window.cancelAnimationFrame = (id) => {
    frames.delete(id);
    const own = asked.get(id);
    asked.delete(id);
    if (own !== undefined) real.cancel(own);
  };
  window.setTimeout = (callback, delay, ...rest) => {
    if (typeof callback !== 'function') return real.after(callback, delay);
    const id = real.after(() => {
      if (held) late.set(id, () => callback(...rest));
      else callback(...rest);
    }, delay);
    return id;
  };
  window.clearTimeout = (id) => {
    late.delete(id);
    real.clear(id);
  };
  window.setInterval = (callback, delay, ...rest) =>
    typeof callback === 'function'
      ? real.every(() => { if (!held) callback(...rest); }, delay)
      : real.every(callback, delay);
  window.__editHold = {
    get held() { return held; },
    hold() { held = true; },
    release() {
      held = false;
      for (const [id, callback] of [...frames]) { frames.delete(id); request(id, callback); }
      for (const [id, run] of [...late]) { late.delete(id); run(); }
    },
  };
})();`;

function shell(token: string) {
  const entry = fileURLToPath(new URL('./client/main.ts', import.meta.url));
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width" />
    <meta name="robots" content="noindex" />
    <meta name="edit-token" content="${token}" />
    <link rel="icon" href="data:," />
    <title>Editor</title>
    <script type="module" src="/@vite/client"></script>
    <script type="module" src="/@fs${entry}"></script>
  </head>
  <body></body>
</html>`;
}

/**
 * @param outside Where the editor is reached from outside this computer, and the password
 *   it asks for there (server/door.ts). Left out, it answers this computer only.
 */
export function editor(outside?: DoorOptions): AstroIntegration {
  const token = randomUUID();
  const door = outside && createDoor(outside);
  return {
    name: 'nando-editor',
    hooks: {
      'astro:config:setup': ({ command, injectScript }) => {
        if (command !== 'dev') return;
        injectScript('head-inline', AT_REST);
        injectScript('head-inline', HOLD);
      },
      'astro:server:setup': ({ server }) => {
        const root = server.config.root;
        let ownUntil = 0;
        const api = createApi({
          root,
          token,
          publicHost: outside?.host,
          writing: () => (ownUntil = Date.now() + OWN_RELOADS_MS),
        });

        if (door) {
          // In front of everything the server answers, its own files and scripts
          // included: first in the line, not where a plugin's turn happens to come.
          server.middlewares.stack.unshift({
            route: '',
            handle: (request: IncomingMessage, response: ServerResponse, next: () => void) => {
              if (!door.answers(request, response)) next();
            },
          });
          // The live connection to the page is not for strangers either.
          server.httpServer?.prependListener('upgrade', (request: IncomingMessage, socket) => {
            if (!door.open(request)) (socket as { destroy: () => void }).destroy();
          });
        }

        // A change to the content makes Astro reload every open page. After one of the
        // editor's own writes, the editor is told instead, and brings its page up to
        // date without losing what is selected (client/page.ts).
        const { hot } = server.environments.client;
        const send = hot.send.bind(hot);
        hot.send = ((...args: Parameters<typeof send>) => {
          const [payload] = args;
          const reload =
            typeof payload === 'object' && (payload as { type?: string }).type === 'full-reload';
          if (reload && Date.now() < ownUntil) {
            send({ type: 'custom', event: 'edit:changed', data: {} });
            return;
          }
          send(...args);
        }) as typeof hot.send;

        server.middlewares.use((request, response, next) => {
          const url = request.url ?? '';
          if (url.startsWith(API)) api(request, response);
          else if (url === '/__edit' || url.startsWith('/__edit/') || url.startsWith('/__edit?')) {
            response.writeHead(200, {
              'content-type': 'text/html; charset=utf-8',
              'cache-control': 'no-store',
            });
            response.end(shell(token));
          } else next();
        });
      },
    },
  };
}
