/**
 * `pnpm editor`: starts the site on this computer with the editor in it, and opens it.
 * `--port 4400` picks the port, `--no-open` leaves the browser alone.
 */
import { fileURLToPath } from 'node:url';
import { dev } from 'astro';
import { editor } from './integration.ts';

const args = process.argv.slice(2);
const option = (name: string) => {
  const at = args.indexOf(name);
  return at >= 0 ? args[at + 1] : undefined;
};

const server = await dev({
  root: fileURLToPath(new URL('..', import.meta.url)),
  integrations: [editor()],
  logLevel: 'warn',
  server: {
    port: Number(option('--port') ?? 4400),
    host: 'localhost',
    open: args.includes('--no-open') ? false : '/__edit/',
  },
});

console.log(`\n  The editor is open at http://localhost:${server.address.port}/__edit/`);
console.log('  Leave this window running while you edit. Press Ctrl+C to stop.\n');
