/**
 * A comment as text for whoever is to act on it, a person or an agent: which page and
 * frame, what was marked and said, and for every element where it is in the page, in the
 * content and in the code. It is written from the record (comment-schema.ts) and from
 * what the server looks up as it writes (`Known`): the content's own values, and where
 * the page's class names are in the source.
 */
import type { Comment, Described, Frame, Mark, Point, Rect, Source } from './comment-schema.ts';
import {
  fileOf,
  keysOf,
  pageFiles,
  ruleNamed,
  saysOf,
  templateOf,
  valueAt,
} from './comment-source.ts';
import { bounds, shapeOf, toUnits } from './comments.ts';

/** Where a class name is in the source: `file:line` each. */
export interface Found {
  markup: string[];
  styles: string[];
  scripts: string[];
}

/** What the text is written with, beside the comment. */
export interface Known {
  /** The content files' values, by their path from the repository's root. */
  files: Record<string, unknown>;
  /** Class names, and where each is in the source. */
  classes: Record<string, Found>;
  /** The commit the site was at, and whether its content had changes not yet published. */
  commit?: string | undefined;
}

/** The longest a value of the content is quoted at. */
const QUOTE = 900;

const px = (box: Rect | Point) => `[${box.map((value) => Math.round(value)).join(', ')}]`;

const stamp = (iso: string) => iso.replace('T', ' ').slice(0, 16);

const quoted = (text: string) =>
  text
    .trim()
    .split('\n')
    .map((line) => `> ${line}`)
    .join('\n');

function boxLine(box: Rect, units: Rect | undefined): string {
  return units ? `${px(box)} px, ${px(units)} units` : `${px(box)} px`;
}

/** “Panel 5, a clip”, with the key it is said under. */
function sourceLine(source: Source, frame: Frame, known: Known): string[] {
  const rule = ruleNamed(source.rule);
  const file = rule && fileOf(rule.file, frame.path);
  if (!rule || !file) return [];
  const keys = keysOf(source, frame.space);
  const lines = [`- Content: \`${file}\` → ${keys.map((key) => `\`${key}\``).join(', ')}`];
  const first = keys[0];
  const value = first === undefined ? undefined : valueAt(known.files[file], first);
  if (value !== undefined) {
    const json = JSON.stringify(value);
    const shown = json.length > QUOTE ? `${json.slice(0, QUOTE)}…` : json;
    lines.push(`  - \`${first}\` now says: \`${shown}\``);
  }
  if (source.place !== undefined) {
    const place = keysOf({ rule: source.rule, index: source.place }, frame.space)[0];
    lines.push(
      `  - The gallery was dealt: the card stood in the place of \`${place}\`, whose \`frame\` and \`phoneFrame\` it had. Its corners (\`radius\`) were dealt apart from both.`,
    );
  }
  return lines;
}

function codeLine(element: Described, known: Known): string[] {
  const names = [
    ...element.classes,
    ...element.within.flatMap((holder) => holder.split('.').slice(1)),
  ];
  const lines: string[] = [];
  const told = new Set<string>();
  for (const name of names) {
    const found = known.classes[name];
    if (!found || told.has(name)) continue;
    told.add(name);
    const parts = [
      found.markup.length > 0 ? `markup ${found.markup.join(', ')}` : '',
      found.styles.length > 0 ? `styles ${found.styles.join(', ')}` : '',
      found.scripts.length > 0 ? `scripts ${found.scripts.join(', ')}` : '',
    ].filter(Boolean);
    if (parts.length > 0) lines.push(`  - \`.${name}\`: ${parts.join('; ')}`);
    if (lines.length >= 5) break;
  }
  return lines.length > 0 ? ['- In the code:', ...lines] : [];
}

/** How the text keeps from saying an element twice: its selector, and the mark that said it. */
type Told = Map<string, number>;

/** Where a point is in a box, as shares of it: “38% across, 17% down”. */
function placeIn([x, y]: Point, [left, top, width, height]: Rect): string {
  const share = (value: number, of: number) =>
    of > 0 ? `${Math.round(Math.min(1, Math.max(0, value / of)) * 100)}%` : '0%';
  return `${share(x - left, width)} across, ${share(y - top, height)} down`;
}

/**
 * Everything known of an element, a line a fact; the second time, only that it is the
 * same one. `brief` leaves out what only its own mark needs.
 */
function elementLines(
  element: Described,
  frame: Frame,
  known: Known,
  told: Told,
  at: number,
  brief = false,
): string[] {
  const before = told.get(element.selector);
  if (before !== undefined) {
    return [
      `- Element: \`${element.selector}\`${before === at ? '' : `, the same as in mark ${before}`}`,
    ];
  }
  told.set(element.selector, at);
  const lines = [`- Element: \`${element.selector}\``];
  if (element.within.length > 0) {
    lines.push(`- Inside: ${element.within.map((holder) => `\`${holder}\``).join(' ‹ ')}`);
  }
  if (element.source) lines.push(...sourceLine(element.source, frame, known));
  lines.push(
    `- Box: ${boxLine(element.box, element.units)}${
      element.whole
        ? ` (the part that shows; all of it is ${px(element.whole)} px, cut off by what holds it)`
        : ''
    }`,
  );
  if (element.text) lines.push(`- Words: “${element.text}”`);
  const attributes = Object.entries(element.attributes ?? {});
  if (attributes.length > 0) {
    lines.push(
      `- Attributes: ${attributes.map(([name, value]) => `${name}="${value}"`).join(' ')}`,
    );
  }
  if (brief) return lines;
  const styles = Object.entries(element.styles ?? {});
  if (styles.length > 0) {
    lines.push(`- Styles: ${styles.map(([name, value]) => `${name}: ${value}`).join('; ')}`);
  }
  lines.push(...codeLine(element, known));
  return lines;
}

/** An element in a line: what it is, where it is said, where it stands. */
function inLine(element: Described, frame: Frame): string {
  const rule = element.source && ruleNamed(element.source.rule);
  const file = rule && fileOf(rule.file, frame.path);
  const key = element.source && keysOf(element.source, frame.space)[0];
  const said = file && key ? ` (\`${key}\` in \`${file}\`)` : '';
  return `${element.name}${said}, \`${element.selector}\`, box ${boxLine(element.box, element.units)}`;
}

/** What a point lies on: an element, or the bare ground inside one, where nothing shows. */
const onName = (over: Described) => (over.ground ? `the bare ground of ${over.name}` : over.name);

function markLines(mark: Mark, at: number, frame: Frame, known: Known, told: Told): string[] {
  const text = mark.text.trim();
  const say = text ? ['', quoted(text), ''] : ['', '_Nothing was written with this mark._', ''];
  const lines = (element: Described, brief = false) =>
    elementLines(element, frame, known, told, at, brief).map((line) => `  ${line}`);
  if (mark.kind === 'element') {
    return [
      `### ${at}. On ${mark.element.name}`,
      ...say,
      ...(mark.missing
        ? ['- This element was no longer on the page when the comment was last opened.']
        : []),
      ...elementLines(mark.element, frame, known, told, at),
    ];
  }
  if (mark.kind === 'note') {
    return [
      `### ${at}. A note at ${px(mark.at)} px`,
      ...say,
      ...(mark.over
        ? [
            `- It lies on ${onName(mark.over)}, ${placeIn(mark.at, mark.over.box)} it:`,
            ...lines(mark.over),
          ]
        : ['- It lies on nothing of the page.']),
    ];
  }
  if (mark.kind === 'arrow') {
    const end = (label: string, point: Point, over: Described | undefined) =>
      over
        ? [
            `- ${label} ${px(point)} px, on ${onName(over)}, ${placeIn(point, over.box)} it:`,
            ...lines(over, true),
          ]
        : [`- ${label} ${px(point)} px, on nothing of the page.`];
    const same = mark.fromOver !== undefined && mark.fromOver.selector === mark.toOver?.selector;
    const [dx, dy] = [mark.to[0] - mark.from[0], mark.to[1] - mark.from[1]];
    // Its head is on bare ground, and something lies on its way on: that is what it means.
    const aimed = mark.aims
      ? [
          `- **It means ${mark.aims.over.name}**: its head stops ${Math.round(mark.aims.by)} px short of it, on bare ground.`,
          ...lines(mark.aims.over, true),
        ]
      : [];
    return [
      `### ${at}. An arrow from ${px(mark.from)} to ${px(mark.to)} px`,
      ...say,
      `- It goes ${Math.abs(Math.round(dx))} px ${dx < 0 ? 'left' : 'right'} and ${Math.abs(Math.round(dy))} px ${dy < 0 ? 'up' : 'down'}${
        frame.canvas
          ? ` (${Math.abs(Math.round(dx / frame.canvas.unit))} and ${Math.abs(Math.round(dy / frame.canvas.unit))} units)`
          : ''
      }.`,
      ...end('It starts at', mark.from, mark.fromOver),
      ...end('It points at', mark.to, mark.toOver),
      ...aimed,
      ...(same && !mark.aims
        ? ['- Both ends are on the same element: it points from one place in it to another.']
        : []),
    ];
  }
  if (mark.kind === 'box') {
    const [x, y, width, height] = mark.box;
    return [
      `### ${at}. A box drawn at ${boxLine(mark.box, toUnits(mark.box, frame.canvas))}`,
      ...say,
      ...(mark.holds.length > 0
        ? [
            '- In the box, the most of it first:',
            ...mark.holds.map((e) => `  - ${inLine(e, frame)}`),
          ]
        : ['- No part of the page lies wholly in it.']),
      ...(mark.over ?? []).flatMap((element) => [
        `- It lies on ${element.name}, from ${placeIn([x, y], element.box)} to ${placeIn([x + width, y + height], element.box)} it:`,
        ...lines(element, true),
      ]),
    ];
  }
  const all = mark.strokes.flat();
  const around = bounds(all);
  return [
    `### ${at}. A drawing by hand: ${shapeOf(mark.strokes)}, within ${boxLine(around, toUnits(around, frame.canvas))}`,
    ...say,
    ...(mark.over.length > 0
      ? ['- It passes over:', ...mark.over.map((e) => `  - ${inLine(e, frame)}`)]
      : ['- It passes over nothing of the page.']),
    `- Its strokes, as points in px: ${mark.strokes
      .map((stroke) => {
        const step = Math.max(1, Math.ceil(stroke.length / 12));
        const kept = stroke.filter((_, index) => index % step === 0 || index === stroke.length - 1);
        return kept.map((point) => px(point)).join(' ');
      })
      .join(' | ')}`,
  ];
}

function frameLines(frame: Frame): string[] {
  const lines = ['## The frame as it was held', ''];
  if (frame.inWindow.length > 0) {
    lines.push('In the window, from its top:', '');
    for (const part of frame.inWindow) {
      const share = part.shown >= 0.995 ? 'all of it' : `${Math.round(part.shown * 100)}% of it`;
      const key = part.source && keysOf(part.source, frame.space)[0];
      const words = part.text ? ` “${part.text}”` : '';
      lines.push(
        `- ${part.name}${key ? ` (\`${key}\`)` : ''}${words}: box ${boxLine(part.box, part.units)}, ${share} in the window`,
      );
    }
    lines.push('');
  }
  if (frame.pointer) {
    const over = frame.pointer.over;
    lines.push(
      `- The pointer was at ${px(frame.pointer.at)} px${over ? `, over ${inLine(over, frame)}` : ''}.`,
    );
  }
  const state = Object.entries(frame.state);
  if (state.length > 0) {
    lines.push(
      `- The page's root said: ${state.map(([name, value]) => (value ? `${name}="${value}"` : name)).join(', ')}.`,
    );
  }
  if (frame.scenes.length > 0) {
    lines.push(
      `- WebGL scenes: ${frame.scenes
        .map(
          (scene) =>
            `${scene.name} (${scene.state}${scene.backend ? `, ${scene.backend}` : ''}${scene.drawing ? ', drawing over the page' : ''})`,
        )
        .join('; ')}.`,
    );
  }
  for (const video of frame.playing) {
    lines.push(`- Playing: ${video.name}, \`${video.src}\`, ${video.seconds.toFixed(1)} s in.`);
  }
  lines.push(`- The page had been open for ${Math.round(frame.seconds)} s.`);
  return lines;
}

/** What has been said of a comment since it was made, each word with who said it and what it did. */
function threadLines(comment: Comment): string[] {
  if (comment.thread.length === 0) return [];
  const lines = ['## The thread', ''];
  for (const message of comment.thread) {
    const who = message.by === 'agent' ? 'the agent' : 'the person';
    const did =
      message.does === 'done'
        ? message.text
          ? ', marking it done'
          : ' marked it done'
        : message.does === 'reopened'
          ? message.text
            ? ', opening it again'
            : ' opened it again'
          : '';
    lines.push(`- ${stamp(message.at)}, ${who}${did}${message.text ? ':' : '.'}`);
    if (message.text)
      lines.push(
        ...quoted(message.text)
          .split('\n')
          .map((line) => `  ${line}`),
      );
  }
  return [...lines, ''];
}

/** Whether the last thing done to a comment was to open it again. */
export function reopened(comment: Pick<Comment, 'status' | 'thread'>): boolean {
  const last = comment.thread.findLast((message) => message.does !== undefined);
  return comment.status === 'open' && last?.does === 'reopened';
}

/** The whole account of a comment. */
export function commentText(comment: Comment, known: Known): string {
  const { frame } = comment;
  const address = frame.path + frame.query;
  const [width, height] = frame.window;
  const far = frame.scrollMax > 0 ? Math.round((frame.scroll / frame.scrollMax) * 100) : 0;
  const files = pageFiles(frame.path);
  const units = frame.space === 'phone' ? 320 : 1024;
  const head = [
    `# Comment ${comment.id} on “${frame.title}” (${address})`,
    '',
    `- Status: ${comment.status}${
      reopened(comment)
        ? ', opened again after it was marked done: the thread’s last words say what is still wanted'
        : ''
    }`,
    `- Made: ${stamp(comment.made)}${comment.edited ? `, changed ${stamp(comment.edited)}` : ''} (UTC)`,
    `- Page: \`${address}\`, drawn by \`${templateOf(frame.path)}\`${
      files.length > 0 ? ` from ${files.map((file) => `\`${file}\``).join(' and ')}` : ''
    }`,
    `- Layout: ${frame.space === 'phone' ? 'the phone’s' : 'the desktop’s'}${
      frame.canvas
        ? ` (a canvas ${units} units wide, \`${frame.canvas.selector}\`: ${frame.canvas.unit.toFixed(4)} px to a unit, its top-left at ${px([frame.canvas.left, frame.canvas.top])} px in the window)`
        : ''
    }`,
    `- Window: ${Math.round(width)} × ${Math.round(height)} px at ${frame.ratio} device pixels to one, scrolled to ${Math.round(frame.scroll)} px of ${Math.round(frame.scrollMax)} (${far}%)`,
    ...(known.commit ? [`- The site was at: ${known.commit}`] : []),
    '- Measures: px are window pixels from the window’s top-left corner as the frame was held, a box is [left, top, width, height]; units are the page’s canvas units, as the content’s `frame` has them.',
    '',
    ...threadLines(comment),
    `## What was marked (${comment.marks.length})`,
    '',
  ];
  const told: Told = new Map();
  const marks = comment.marks.flatMap((mark, index) => [
    ...markLines(mark, index + 1, frame, known, told),
    '',
  ]);
  const again = [
    '',
    '## To see the frame again',
    '',
    `Open \`${address}\` in a window ${Math.round(width)} × ${Math.round(height)} px and scroll to ${Math.round(frame.scroll)} px. In the editor (\`pnpm editor\`): Comment, then number ${comment.id} in the list.`,
    '',
    `When it is dealt with, say what was done: \`pnpm comments done ${comment.id} "…"\`. To ask or answer without closing it: \`pnpm comments say ${comment.id} "…"\`. Both are added to its thread, where the person who made it reads them.`,
    '',
  ];
  return [...head, ...marks, ...frameLines(frame), ...again].join('\n');
}

/** The class names a comment's text wants looked up in the source. */
export function classesOf(comment: Pick<Comment, 'marks'>): string[] {
  const names = new Set<string>();
  const take = (element: Described | undefined) => {
    if (!element) return;
    for (const name of element.classes) names.add(name);
    for (const holder of element.within)
      for (const name of holder.split('.').slice(1)) names.add(name);
  };
  for (const mark of comment.marks) {
    if (mark.kind === 'element') take(mark.element);
    else if (mark.kind === 'note') take(mark.over);
  }
  return [...names];
}

/** The parts of the content a comment's text quotes: their files, from the repository's root. */
export function filesOf(comment: Pick<Comment, 'frame'>): string[] {
  return pageFiles(comment.frame.path);
}

/** The line a comment is listed by for an agent: its number, its page, what it says first. */
export function listLine(comment: Comment, says: string): string {
  return `${comment.id}. [${comment.status}] ${comment.frame.path}${comment.frame.query} — ${says} (${saysOfMarks(comment)})`;
}

function saysOfMarks(comment: Comment): string {
  const count = comment.marks.length;
  const said = comment.thread.filter((message) => message.text !== '').length;
  return `${count === 1 ? '1 mark' : `${count} marks`}${
    said === 0 ? '' : said === 1 ? ', 1 message' : `, ${said} messages`
  }${reopened(comment) ? ', opened again' : ''}`;
}

export { saysOf };
