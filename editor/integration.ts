/**
 * The editor, as a part of Astro's dev server (`pnpm editor`; see the README, "The
 * editor"). It adds three things to the server and nothing to the built site:
 * - the editor's own page at `/__edit/`, which shows the site's pages in a frame;
 * - the requests that page makes to read and write the content (server/api.ts);
 * - a line in every page's head that puts a page opened with `?edit` at rest
 *   (`data-still`, src/scripts/lib/preferences.ts), for the editor to work on.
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
        if (command === 'dev') injectScript('head-inline', AT_REST);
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
