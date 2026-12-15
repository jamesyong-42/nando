/**
 * The door: what stands in front of the editor when it can be reached from outside this
 * computer (`pnpm editor --public-host …`, the README's "The editor from elsewhere").
 *
 * The editor writes to this folder and publishes the site with this computer's own
 * access, so nothing of it is served through the door without the password: no page, no
 * script, no request of the editor's. Whoever gives it gets a cookie for this run of the
 * editor. With the door on, it stands in front of this computer's own browser as well:
 * what a request says about where it comes from is not to be trusted.
 */
import { randomUUID, timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';

export interface DoorOptions {
  /** The address the editor is reached at from outside, as a browser sends it: `name` or `name:port`. */
  host: string;
  password: string;
}

/** A password has to be at least this long: the door is on the open internet. */
export const SHORTEST_PASSWORD = 12;
/** Where the password is sent to. */
export const LOGIN = '/__edit/login';
const COOKIE = 'edit-session';
/** A wrong password is answered this much later, in milliseconds: guessing is slow. */
const WRONG_WAITS = 800;

const same = (a: string, b: string) => {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
};

/** The cookies a request carries. */
export function cookiesOf(request: IncomingMessage): Map<string, string> {
  const cookies = new Map<string, string>();
  for (const part of (request.headers.cookie ?? '').split(';')) {
    const at = part.indexOf('=');
    if (at > 0) cookies.set(part.slice(0, at).trim(), part.slice(at + 1).trim());
  }
  return cookies;
}

function page(wrong: boolean) {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="robots" content="noindex" />
    <link rel="icon" href="data:," />
    <title>Editor</title>
    <style>
      body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #dedede; color: #0019ff; font: 16px/1.4 system-ui, sans-serif; }
      form { display: grid; gap: 12px; width: min(320px, 86vw); }
      label { font-size: 14px; }
      input, button { font: inherit; padding: 10px 12px; border: 1px solid currentColor; border-radius: 0; background: none; color: inherit; }
      button { background: #0019ff; color: #dedede; cursor: pointer; }
      p { margin: 0; font-size: 14px; }
    </style>
  </head>
  <body>
    <form method="post" action="${LOGIN}">
      <label for="password">Password for the editor</label>
      <input id="password" name="password" type="password" autocomplete="current-password" required autofocus />
      <button type="submit">Open the editor</button>
      ${wrong ? '<p role="alert">That is not the password.</p>' : ''}
    </form>
  </body>
</html>`;
}

async function sent(request: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    const part = chunk as Buffer;
    size += part.length;
    // A password is short: more than this is not one.
    if (size > 4096) return '';
    chunks.push(part);
  }
  return new URLSearchParams(Buffer.concat(chunks).toString('utf8')).get('password') ?? '';
}

export interface Door {
  /** Whether a request has been let in: it carries this run's cookie. */
  open: (request: IncomingMessage) => boolean;
  /**
   * Answers a request that has not been let in (with the page that asks for the
   * password, or a refusal) and the password when it is sent. Returns false for a
   * request that may pass.
   */
  answers: (request: IncomingMessage, response: ServerResponse) => boolean;
}

export function createDoor({ password }: DoorOptions, wait: number = WRONG_WAITS): Door {
  if (password.length < SHORTEST_PASSWORD) {
    throw new Error(`The editor's password has to be at least ${SHORTEST_PASSWORD} characters.`);
  }
  /** What the cookie holds, for this run of the editor. */
  const session = randomUUID();
  const open = (request: IncomingMessage) => same(cookiesOf(request).get(COOKIE) ?? '', session);

  const show = (response: ServerResponse, wrong: boolean) => {
    response.writeHead(401, {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
    });
    response.end(page(wrong));
  };

  async function enter(request: IncomingMessage, response: ServerResponse) {
    if (same(await sent(request), password)) {
      // Over https from outside; this computer's own browser comes without.
      const secure = request.headers['x-forwarded-proto'] === 'https' ? ' Secure;' : '';
      response.writeHead(303, {
        location: '/__edit/',
        'cache-control': 'no-store',
        'set-cookie': `${COOKIE}=${session}; Path=/; HttpOnly;${secure} SameSite=Strict`,
      });
      response.end();
      return;
    }
    await new Promise((done) => setTimeout(done, wait));
    show(response, true);
  }

  return {
    open,
    answers(request, response) {
      if (open(request)) return false;
      const path = (request.url ?? '/').split('?')[0] ?? '/';
      if (request.method === 'POST' && path === LOGIN) {
        enter(request, response).catch(() => {
          if (!response.headersSent) response.writeHead(500);
          response.end();
        });
        return true;
      }
      // A page that was asked for shows the form; anything else is simply refused.
      const wantsPage =
        request.method === 'GET' && (request.headers.accept ?? '').includes('text/html');
      if (wantsPage) show(response, false);
      else {
        response.writeHead(401, { 'content-type': 'text/plain', 'cache-control': 'no-store' });
        response.end('The editor asks for its password first.');
      }
      return true;
    },
  };
}
