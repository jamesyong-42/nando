import { Jelly, prepare, wake } from './jelly';
import {
  BEAT,
  echo,
  flood,
  FLOOD,
  KEPT_SIZE,
  keepsake,
  KICK,
  TIGHT,
  tightened,
} from './lib/heart-beat';
import { extend, readHeart, type Place, type Point, type Verdict } from './lib/heart-gesture';
import { Spring } from './lib/spring';

/** A heart whose loop the pen has stopped closing is taken as drawn after this long, in ms. */
const SETTLES = 120;

/** What the page answers, line by line: together they fill the window (cursor.css). */
const WORDS = ['I LUV', 'U 2!'] as const;
/** The cursor's own colour (cursor.css), and its trail where it is freshest. */
const ACID = '#eaff00';
const TRAIL = { alpha: 0.68, width: 2.2 } as const;
/** The page's ink, for the flood the words stand in: literal, as the cursor's colour is. */
const INK = '#001eff';
/** The line of a heart that has been caught. */
const LINE = 4;
/** The heart swells and gives as a pressed pill does: quick, with a little swing… */
const BODY = { frequency: 15, swing: 0.3, squash: 0.012 } as const;
/** …follows the pointer as a lens does (LENS_FOLLOW there), and shrinks a little softer. */
const FOLLOW = 16;
const SHRINK = { frequency: 13, swing: 0.85 } as const;
/** The words are far larger than the opening lettering: the pointer reaches less far, in ems. */
const REACH = { lens: 0.4, drag: 1.3 } as const;
/** Their letters are painted anew whenever their weight changes: in whole pixels, then. */
const GRAIN = 1;
/** How much of a beat shows as a fill, and how much at most. */
const FLUSH = { per: 2.5, most: 0.35 } as const;

interface Stage {
  canvas: HTMLCanvasElement;
  context: CanvasRenderingContext2D;
  message: HTMLElement;
  jelly: Jelly;
  letters: number;
}

let stage: Stage | undefined;

function build(): Stage | undefined {
  if (stage) return stage;
  const canvas = document.createElement('canvas');
  canvas.className = 'cursor-heart';
  canvas.setAttribute('aria-hidden', 'true');
  const context = canvas.getContext('2d');
  if (!context) return undefined;
  const message = document.createElement('div');
  message.className = 'heart-message';
  message.setAttribute('aria-hidden', 'true');
  for (const words of WORDS) {
    const line = document.createElement('span');
    line.className = 'heart-line';
    line.dataset.jellyText = '';
    line.textContent = words;
    message.append(line);
  }
  document.body.append(canvas, message);
  // Letter by letter, as a link's text is, and each letter's ink in a box of its own:
  // the jelly moves the letter, and the ink arrives and leaves inside it.
  prepare(message);
  const letters = [...message.querySelectorAll<HTMLElement>('.jelly-letter')];
  for (const [index, letter] of letters.entries()) {
    const glyph = document.createElement('span');
    glyph.className = 'heart-glyph';
    glyph.dataset.glyph = letter.textContent;
    glyph.style.setProperty('--n', String(index));
    glyph.append(...letter.childNodes);
    letter.append(glyph);
  }
  const jelly = new Jelly(message);
  jelly.reach = REACH.lens;
  jelly.side = REACH.drag;
  jelly.grain = GRAIN;
  stage = { canvas, context, message, jelly, letters: letters.length };
  return stage;
}

/** A closed, smooth line through points. */
function trace(context: CanvasRenderingContext2D, points: readonly Place[]) {
  const last = points.at(-1);
  const first = points[0];
  if (!first || !last) return;
  context.beginPath();
  context.moveTo((last.x + first.x) / 2, (last.y + first.y) / 2);
  for (const [index, point] of points.entries()) {
    const next = points[(index + 1) % points.length] ?? first;
    context.quadraticCurveTo(point.x, point.y, (point.x + next.x) / 2, (point.y + next.y) / 2);
  }
  context.closePath();
}

/** The middle of an outline's box. */
function middleOf(points: readonly Place[]): Place {
  let left = Infinity;
  let right = -Infinity;
  let top = Infinity;
  let bottom = -Infinity;
  for (const point of points) {
    left = Math.min(left, point.x);
    right = Math.max(right, point.x);
    top = Math.min(top, point.y);
    bottom = Math.max(bottom, point.y);
  }
  return { x: (left + right) / 2, y: (top + bottom) / 2 };
}

/** What the cursor (cursor.ts) lends to whoever watches its pen. */
export interface Pen {
  /** Where the pointer is now, if it is in the window. */
  pointer: () => Place | undefined;
  /** The trail gives up what it has drawn since `since`: the heart takes its line over. */
  lift: (since: number) => void;
  /** The cursor wears this outline for a while (WORN in lib/heart-beat.ts). */
  keep: (outline: string) => void;
}

/** What is told of the pen. */
export interface Watch {
  /** Every point it goes through. */
  see: (point: Point) => void;
  /** It has been lifted and put down somewhere else: what it draws now is another line. */
  down: () => void;
}

/**
 * Watches the cursor's pen for a heart (lib/heart-gesture.ts) and answers each one.
 * Returns what is to be told of the pen. `?heart=debug` also shows how
 * each loop was judged, and collects drawings (heart-debug.ts).
 */
export function watchHeart(pen: Pen): Watch {
  /** What the pen has drawn lately, and the best closing of the loop it is closing now. */
  const path: Point[] = [];
  let closed: Verdict | undefined;
  let settles = 0;
  let answering = false;
  let debug: ((point: Point, verdict: Verdict | undefined) => void) | undefined;
  if (new URLSearchParams(location.search).get('heart') === 'debug') {
    void import('./heart-debug').then(({ setupHeartDebug }) => {
      debug = setupHeartDebug();
    });
  }

  /** The page answers the heart the pen has just closed. */
  function answer() {
    const heart = closed;
    closed = undefined;
    window.clearTimeout(settles);
    if (!heart || answering) return;
    answering = true;
    pen.lift(heart.since);
    path.length = 0;
    void playHeart(heart, pen.pointer, pen.keep).finally(() => {
      answering = false;
      path.length = 0;
    });
  }

  // A heart counts once its loop closes no further: the pen moves on, or rests.
  function see(point: Point) {
    // The path is read only where the pen has moved on, and in full only for the readout.
    const grown = extend(path, point);
    const found = grown && (debug || !answering) ? readHeart(path, Boolean(debug)) : undefined;
    if (grown) debug?.(point, found);
    if (answering) return;
    window.clearTimeout(settles);
    if (grown) {
      if (found?.heart && (!closed || found.gap <= closed.gap)) closed = found;
      else if (closed && (!found?.heart || found.gap > closed.gap + 2)) answer();
    }
    if (closed) settles = window.setTimeout(answer, SETTLES);
  }
  return {
    see,
    down() {
      if (closed) answer();
      path.length = 0;
    },
  };
}

/**
 * Answers a heart the visitor has drawn, in one motion: the line is caught and drawn
 * clean, beats twice and sends an echo out with each beat, the page says its words on
 * the second, and the heart goes to the pointer, which keeps it (`keep` is given its
 * outline). Resolves when all of it is over.
 *
 * @param pointer Where the pointer is now, if it is in the window.
 */
function playHeart(
  heart: Verdict,
  pointer: () => Place | undefined,
  keep: (outline: string) => void,
): Promise<void> {
  const made = build();
  if (!made) return Promise.resolve();
  const { canvas, context, message, jelly, letters } = made;
  const density = Math.min(devicePixelRatio, 2);
  canvas.width = Math.round(innerWidth * density);
  canvas.height = Math.round(innerHeight * density);
  canvas.style.height = `${innerHeight}px`;
  context.setTransform(density, 0, 0, density, 0, 0);
  context.lineJoin = 'round';
  context.strokeStyle = ACID;
  context.fillStyle = ACID;
  message.hidden = false;

  const from = middleOf(tightened(heart.outline, heart.ideal, TIGHT));
  const caught = new Spring(20, 1);
  const tight = new Spring(14, 0.7);
  const beat = new Spring(BODY.frequency, BODY.swing, 1);
  const small = new Spring(SHRINK.frequency, SHRINK.swing, 1);
  const x = new Spring(FOLLOW, 1, from.x);
  const y = new Spring(FOLLOW, 1, from.y);
  const least = KEPT_SIZE / Math.max(heart.width, heart.height);
  // An echo has left the window when the heart's narrowest half has reached its far corner.
  const far = Math.max(
    ...[0, innerWidth].flatMap((cx) =>
      [0, innerHeight].map((cy) => Math.hypot(cx - from.x, cy - from.y)),
    ),
  );
  const reach = (1.3 * far) / (0.5 * Math.min(heart.width, heart.height));
  const echoes: { born: number; shape: Place[]; about: Place }[] = [];
  const ends = BEAT.dub + BEAT.stands + letters * BEAT.each + BEAT.leaves + 0.1;
  let age = 0;
  let before = performance.now();
  let beats = 0;
  let kept = false;
  /** What the canvas shows, while that is nothing that moves: it is not drawn again. */
  let shown = '';

  return new Promise((resolve) => {
    function frame(now: number) {
      const seconds = Math.min(1 / 30, Math.max(0.001, (now - before) / 1000));
      before = now;
      age += seconds;
      caught.step(1, seconds);
      tight.step(TIGHT, seconds);
      const shape = tightened(heart.outline, heart.ideal, tight.value);
      const about = middleOf(shape);
      const at = pointer();

      if (beats === 0 && age >= BEAT.lub) {
        beats = 1;
        beat.velocity += KICK.lub;
        echoes.push({ born: age, shape, about });
      }
      if (beats === 1 && age >= BEAT.dub) {
        beats = 2;
        beat.velocity += KICK.dub;
        echoes.push({ born: age, shape, about });
        message.dataset.said = 'in';
      }
      beat.step(1, seconds);
      if (beats === 2 && message.dataset.said === 'in' && age >= BEAT.dub + BEAT.stands) {
        message.dataset.said = 'out';
      }
      // The heart makes for the pointer, and stays with it: the flood goes back into it.
      if (age >= BEAT.goes && at) {
        x.step(at.x, seconds);
        y.step(at.y, seconds);
      }
      if (age >= BEAT.goes && !kept) {
        small.step(least, seconds);
        const there = !at || Math.hypot(at.x - x.value, at.y - y.value) < 1.5;
        if ((there && Math.abs(small.value - least) < 0.004) || age >= BEAT.goes + BEAT.arrives) {
          kept = true;
          keep(keepsake(shape));
        }
      }

      // The flood: the heart, grown until its narrowest part reaches the furthest corner.
      const within = Math.max(
        0.12 * Math.min(heart.width, heart.height),
        Math.min(...shape.map((point) => Math.hypot(point.x - about.x, point.y - about.y))),
      );
      const corner = Math.max(
        ...[0, innerWidth].flatMap((cx) =>
          [0, innerHeight].map((cy) => Math.hypot(cx - x.value, cy - y.value)),
        ),
      );
      const cover = (1.15 * corner) / within;
      const ink = flood(age - BEAT.dub, cover, least);
      const covers = ink !== undefined && ink.scale >= 0.999 * cover && ink.alpha >= FLOOD.alpha;
      // Once the heart is kept and the echoes have gone, the window is all ink or all
      // clear for a while: one picture, drawn once.
      const moving = !kept || echoes.some((sent) => echo(age - sent.born, reach));
      const still = moving || (ink && !covers) ? '' : ink ? 'ink' : 'clear';
      const drawn = still !== '' && still === shown;
      shown = still;
      if (!drawn) {
        context.clearRect(0, 0, innerWidth, innerHeight);
        if (ink) {
          context.globalAlpha = ink.alpha;
          context.fillStyle = INK;
          if (covers) {
            context.fillRect(0, 0, innerWidth, innerHeight);
          } else {
            trace(
              context,
              shape.map((point) => ({
                x: x.value + (point.x - about.x) * ink.scale,
                y: y.value + (point.y - about.y) * ink.scale,
              })),
            );
            context.fill();
          }
          context.fillStyle = ACID;
        }
      }
      for (const sent of echoes) {
        const now = echo(age - sent.born, reach);
        if (!now) continue;
        context.globalAlpha = now.alpha;
        context.lineWidth = now.width;
        trace(
          context,
          sent.shape.map((point) => ({
            x: sent.about.x + (point.x - sent.about.x) * now.scale,
            y: sent.about.y + (point.y - sent.about.y) * now.scale,
          })),
        );
        context.stroke();
      }
      if (!kept) {
        // Flattened one way and drawn out the other by as much as it is moving, as the
        // pill is; and how far it has got on its way to the pointer.
        const squash = Math.max(-0.08, Math.min(0.08, beat.velocity * BODY.squash));
        const gone = Math.max(0, Math.min(1, (1 - small.value) / (1 - least)));
        const across = (beat.value + squash) * small.value;
        const down = (beat.value - squash) * small.value;
        trace(
          context,
          shape.map((point) => ({
            x: x.value + (point.x - about.x) * across,
            y: y.value + (point.y - about.y) * down,
          })),
        );
        // On the page a beat shows as a flush; on the ink the heart is filled outright.
        const flush = Math.max(0, Math.min(FLUSH.most, (beat.value - 1) * FLUSH.per));
        context.globalAlpha = Math.max(flush, gone, ink ? ink.alpha / FLOOD.alpha : 0);
        context.fill();
        context.globalAlpha = TRAIL.alpha + (1 - TRAIL.alpha) * caught.value;
        context.lineWidth = (TRAIL.width + (LINE - TRAIL.width) * caught.value) * (1 - gone);
        if (context.lineWidth > 0.05) context.stroke();
      }
      context.globalAlpha = 1;

      // The words are in the jelly while they stand, under the pointer wherever it is.
      jelly.aim = message.dataset.said === 'in' ? at : undefined;
      if (jelly.aim) wake(jelly);

      if (age < ends) {
        requestAnimationFrame(frame);
        return;
      }
      context.clearRect(0, 0, innerWidth, innerHeight);
      delete message.dataset.said;
      message.hidden = true;
      if (!kept) keep(keepsake(shape));
      resolve();
    }
    requestAnimationFrame(frame);
  });
}
