/**
 * `pnpm editor`: starts the site on this computer with the editor in it, and opens it.
 * `--port 4400` picks the port, `--no-open` leaves the browser alone.
 *
 * `--public-host name[:port]` is for an editor that is reached from outside this
 * computer, through a tunnel that ends here (the README's "The editor from elsewhere"):
 * the address it has there. It then asks everyone for the password in `EDITOR_PASSWORD`,
 * this computer's own browser included (server/door.ts).
 */
import { fileURLToPath } from 'node:url';
import { dev } from 'astro';
import { editor } from './integration.ts';
import { SHORTEST_PASSWORD } from './server/door.ts';

const args = process.argv.slice(2);
const option = (name: string) => {
  const at = args.indexOf(name);
  return at >= 0 ? args[at + 1] : undefined;
};

const publicHost = option('--public-host');
const password = process.env.EDITOR_PASSWORD ?? '';
if (publicHost !== undefined && password.length < SHORTEST_PASSWORD) {
  console.error(
    `\n  An editor that is reached from outside needs a password of at least ${SHORTEST_PASSWORD} characters:\n  EDITOR_PASSWORD='…' pnpm editor --public-host ${publicHost}\n`,
  );
  process.exit(2);
}

const server = await dev({
  root: fileURLToPath(new URL('..', import.meta.url)),
  integrations: [editor(publicHost === undefined ? undefined : { host: publicHost, password })],
  logLevel: 'warn',
  server: {
    port: Number(option('--port') ?? 4400),
    // A tunnel hands its requests to 127.0.0.1, which `localhost` is not always.
    host: publicHost === undefined ? 'localhost' : '127.0.0.1',
    open: args.includes('--no-open') ? false : '/__edit/',
    // The dev server answers only the names it knows.
    ...(publicHost === undefined ? {} : { allowedHosts: [publicHost.replace(/:\d+$/, '')] }),
  },
});

if (publicHost !== undefined) {
  console.log(`\n  From outside, behind its password: https://${publicHost}/__edit/`);
}
console.log(`\n  The editor is open at http://localhost:${server.address.port}/__edit/`);
console.log('  Leave this window running while you edit. Press Ctrl+C to stop.\n');
