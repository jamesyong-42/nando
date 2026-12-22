/**
 * `pnpm comments`: the comments made in the editor, as text for whoever is to act on
 * them, and that one's answers (the README, "Comments"). Each account is written afresh
 * from the content and the code as they are now. What is said here goes into a comment's
 * thread as the agent's word; the person's own is added in the editor.
 *
 *   pnpm comments                 every open comment
 *   pnpm comments all             every comment, a line each
 *   pnpm comments 4               comment 4
 *   pnpm comments done 4 "…"      marks comment 4 as dealt with, with what was done
 *   pnpm comments say 4 "…"       a question or an answer; the comment stays as it is
 *   pnpm comments open 4          opens comment 4 again
 */
import { fileURLToPath } from 'node:url';
import { listLine } from './lib/comment-text.ts';
import { summary } from './lib/comments.ts';
import { Comments } from './server/comments.ts';

const comments = new Comments(fileURLToPath(new URL('..', import.meta.url)));
const [first, second, ...rest] = process.argv.slice(2);
const said = rest.join(' ');

try {
  if (first === 'done' || first === 'say') {
    if (first === 'say' && said.trim() === '') throw new Error('Say what: pnpm comments say 4 "…"');
    const changed = await comments.say(
      Number(second),
      said,
      'agent',
      first === 'done' ? 'done' : undefined,
    );
    console.log(
      first === 'done'
        ? `Comment ${changed.id} is done${said.trim() ? ', with what was done in its thread' : ''}.`
        : `Added to comment ${changed.id}'s thread. It is ${changed.status}.`,
    );
  } else if (first === 'open') {
    const changed = await comments.setStatus(Number(second), 'open', 'agent');
    console.log(`Comment ${changed.id} is open.`);
  } else if (first === 'all') {
    const all = await comments.list();
    console.log(
      all.length === 0
        ? 'There are no comments.'
        : all.map((comment) => listLine(comment, summary(comment.marks))).join('\n'),
    );
  } else if (first !== undefined) {
    console.log(await comments.text(await comments.read(Number(first))));
  } else {
    console.log(await comments.openText());
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}
