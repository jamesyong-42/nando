// PostToolUse hook: formats each file Claude edits with the project's Prettier, so diffs
// stay clean without a separate pass. It never blocks Claude: `pnpm verify` still reports
// anything left unformatted. Prettier itself skips files in .gitignore and .prettierignore.
import { execFileSync } from 'node:child_process';
import path from 'node:path';

const FORMATTED = /\.(astro|[cm]?[jt]s|json|css|md|ya?ml)$/;
const root = path.resolve(
  process.env.CLAUDE_PROJECT_DIR ?? path.join(import.meta.dirname, '../..'),
);

let input = '';
for await (const chunk of process.stdin) input += chunk;

let file;
try {
  file = JSON.parse(input).tool_input?.file_path;
} catch {
  // Not a tool event: nothing to format.
}

if (typeof file === 'string' && file.startsWith(root + path.sep) && FORMATTED.test(file)) {
  try {
    execFileSync(
      path.join(root, 'node_modules', '.bin', 'prettier'),
      ['--write', '--ignore-unknown', '--log-level', 'warn', file],
      { cwd: root, stdio: ['ignore', 'ignore', 'inherit'] },
    );
  } catch {
    // A file Prettier cannot parse is left as written; `pnpm verify` will flag it.
  }
}
