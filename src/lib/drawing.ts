/**
 * The owner's animated drawings, read for the site to draw itself: his logo, for the
 * opening spread (Signature.astro), and "this is", for the wash between pages
 * (scripts/hand-atlas.ts). They are his strokes, in his order and at his pace, but each
 * as a share of one motion, so that a page can write as much of a drawing as it likes.
 *
 * In his pictures every stroke, and every letter that moves, has a class of its own,
 * whose animation says when it is drawn, in percent of an endless loop: written, held for
 * a moment, and taken back the way it came. Pure, so it can be tested without a picture.
 */

/** A line of the pen: its shape and when it is drawn, as shares of the writing (0…1). */
export interface Stroke {
  d: string;
  /** The pen's width, in the picture's units. */
  width: number;
  from: number;
  /** How long it takes. */
  takes: number;
  /** Fast at first and slowing down, as the capitals are; otherwise evenly. */
  dashes: boolean;
  /** The pen starts at the path's end. */
  backwards: boolean;
}

/** Strokes that belong together; a capital springs up to its size as it is drawn. */
export interface Letter {
  strokes: Stroke[];
  spring?: {
    /** What it grows about, in the picture's units. */
    x: number;
    y: number;
    /** When it starts, is past its size, is a little short of it, and is there. */
    times: [number, number, number, number];
  };
}

export interface Drawing {
  viewBox: string;
  colour: string;
  letters: Letter[];
}

const attribute = (tag: string, name: string) =>
  new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1] ?? '';

function need<T>(value: T | undefined, what: string): T {
  if (value === undefined) throw new Error(`the animated drawing cannot be read: ${what}`);
  return value;
}

interface Step {
  /** From when to when it holds, in percent. */
  from: number;
  to: number;
  says: string;
}

/** The steps of the animation a class names. */
function stepsOf(css: string, name: string): Step[] {
  const named = need(
    new RegExp(`\\.${name}\\s*\\{[^}]*animation:\\s*([\\w-]+)`).exec(css) ?? undefined,
    `.${name} has no animation`,
  );
  const start = css.search(new RegExp(`@keyframes\\s+${named[1]}\\s*\\{`));
  if (start < 0) throw new Error(`the animated drawing cannot be read: no @keyframes ${named[1]}`);
  const body = css.slice(css.indexOf('{', start) + 1);
  // Up to the brace that closes the animation: the one a step has not opened.
  const steps: Step[] = [];
  const step = /\s*(?:([\d.%,\s]+)\{([^}]*)\}|(\}))/y;
  for (let match = step.exec(body); match && !match[3]; match = step.exec(body)) {
    const times = [...(match[1] ?? '').matchAll(/([\d.]+)%/g)].map((time) => Number(time[1]));
    steps.push({ from: Math.min(...times), to: Math.max(...times), says: match[2] ?? '' });
  }
  return steps;
}

/** What a stroke's own tag says, or the rule of one of its classes. */
function paint(css: string, tag: string, name: string): string {
  const classes = attribute(tag, 'class').split(' ').filter(Boolean);
  const ruled = classes.map(
    (one) => new RegExp(`\\.${one}\\s*\\{[^}]*[\\s;{]${name}:\\s*([^;}]+)`).exec(css)?.[1],
  );
  const says = [attribute(tag, name), ...ruled].find((value) => value);
  return need(says, `a stroke has no ${name}`).trim();
}

/** When a stroke is drawn, in percent of the loop. */
function drawn(steps: readonly Step[], name: string) {
  const offset = (step: Step) => Number(/stroke-dashoffset:\s*(-?[\d.]+)/.exec(step.says)?.[1]);
  const at = steps.findIndex((step) => offset(step) === 0);
  const whole = steps[at];
  const before = steps[at - 1];
  if (!whole || !before)
    throw new Error(`the animated drawing cannot be read: .${name} is not drawn`);
  return {
    from: before.to,
    to: whole.from,
    dashes: before.says.includes('cubic-bezier'),
    backwards: offset(before) < 0,
  };
}

export function drawingOf(svg: string): Drawing {
  const css = need(/<style>([\s\S]*?)<\/style>/.exec(svg)?.[1], 'it has no <style>');
  const drawing = svg.slice(svg.indexOf('</style>'));
  const classOf = (tag: string) => need(attribute(tag, 'class').split(' ').at(-1), 'no class');
  // A letter is a group; a stroke outside of any is a letter by itself.
  const groups = [...drawing.matchAll(/<g\b[^>]*>[\s\S]*?<\/g>|<path\b[^>]*>/g)].map(
    ([tag]) => tag,
  );
  const read = groups.map((group) => ({
    group,
    strokes: [...group.matchAll(/<path\b[^>]*>/g)].map(([tag]) => ({
      tag,
      ...drawn(stepsOf(css, classOf(tag)), classOf(tag)),
    })),
  }));
  const strokes = read.flatMap((letter) => letter.strokes);
  const first = need(strokes[0], 'it has no strokes');
  const written = Math.max(...strokes.map((stroke) => stroke.to));

  const springOf = (group: string): Letter['spring'] => {
    if (!group.startsWith('<g')) return undefined;
    const name = classOf(group);
    const about = need(
      new RegExp(`\\.${name}\\s*\\{[^}]*transform-origin:\\s*([\\d.]+)px\\s+([\\d.]+)px`).exec(
        css,
      ) ?? undefined,
      `.${name} has no transform-origin`,
    );
    const [starts, over, under, there] = stepsOf(css, name);
    if (!starts || !over || !under || !there) {
      throw new Error(`the animated drawing cannot be read: .${name} does not spring`);
    }
    return {
      x: Number(about[1]),
      y: Number(about[2]),
      times: [starts.to / written, over.from / written, under.from / written, there.from / written],
    };
  };

  return {
    viewBox: need(attribute(svg, 'viewBox') || undefined, 'it has no viewBox'),
    colour: paint(css, first.tag, 'stroke'),
    letters: read.map(({ group, strokes: lines }) => {
      const spring = springOf(group);
      return {
        strokes: lines.map(({ tag, from, to, dashes, backwards }) => ({
          d: attribute(tag, 'd'),
          width: Number(paint(css, tag, 'stroke-width')),
          from: from / written,
          takes: (to - from) / written,
          dashes,
          backwards,
        })),
        ...(spring && { spring }),
      };
    }),
  };
}
