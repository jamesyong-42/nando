import {
  dabStrength,
  grainShift,
  RING,
  ringRadius,
  ringStretch,
  strokeTo,
  TRAIL,
  type Dab,
} from './lib/cursor';
import { isKeepsake, stillWorn, worn, WORN } from './lib/heart-beat';
import type { Watch } from './heart';
import type { Point } from './lib/heart-gesture';
import { media, REDUCED_MOTION } from './lib/preferences';

/** Where the heart the cursor wears is kept, so that it goes with it from page to page. */
const KEPT = 'heart';

function kept(): string | null {
  try {
    return sessionStorage.getItem(KEPT);
  } catch {
    return null;
  }
}

function keep(heart: string | null) {
  try {
    if (heart === null) sessionStorage.removeItem(KEPT);
    else sessionStorage.setItem(KEPT, heart);
  } catch {
    // Without storage the heart is worn on this page only.
  }
}

/** How far above a finger the heart it wears is shown, in pixels: under it nobody sees it. */
const ABOVE_FINGER = 48;

/**
 * Replaces the mouse cursor with an acid-green ring and a fading trail, both as the
 * original site has them (the numbers are in lib/cursor.ts): a ring that grows and is
 * drawn out along its way the faster it goes, and a trail three pixels wide with a
 * grain beside it. The trail is a
 * pen: when the visitor draws a heart with it, the page answers, and the cursor wears
 * that heart for a while, on whatever page, before it is its dot again
 * (src/scripts/heart.ts, which watches the pen and is loaded once the mouse has moved).
 *
 * A finger draws the same trail, and a heart with it, while the page scrolls under it as
 * ever. It has no ring: the page shows one only for the heart it has been given to wear,
 * a little above it. Disabled for reduced motion and forced colours (see cursor.css).
 */
export function setupCursor() {
  const calm = media(REDUCED_MOTION);
  if (calm.matches) return;
  const mouse = media('(pointer: fine) and (hover: hover)');
  // What a phone has instead of a pointer that hovers: how it is held.
  if (!mouse.matches) {
    import('./sway').then(({ setupSway }) => setupSway()).catch(() => undefined);
  }
  const canvas = document.createElement('canvas');
  canvas.className = 'cursor-trail';
  canvas.setAttribute('aria-hidden', 'true');
  const context = canvas.getContext('2d');
  if (!context) return;
  const ring = document.createElement('div');
  ring.className = 'cursor-ring';
  ring.setAttribute('aria-hidden', 'true');
  // The ring and its dot are the original's drawing: a line about a radius, which
  // changes, and a dot (styled in cursor.css).
  const SVG = 'http://www.w3.org/2000/svg';
  const shape = document.createElementNS(SVG, 'svg');
  shape.setAttribute('viewBox', '-30 -30 60 60');
  shape.classList.add('cursor-shape');
  const line = document.createElementNS(SVG, 'circle');
  line.classList.add('cursor-line');
  line.setAttribute('r', String(RING.radius));
  const dot = document.createElementNS(SVG, 'circle');
  dot.classList.add('cursor-dot');
  dot.setAttribute('r', '2.5');
  shape.append(line, dot);
  ring.append(shape);
  document.body.append(canvas, ring);

  const trail: Dab[] = [];
  let pointer: Point | undefined;
  /** The dab the pen is at while it is down: the next move is drawn from there. */
  let pen: Dab | undefined;
  /** Where the pointer was at the last frame, and the ring's radius now. */
  let before: { x: number; y: number } | undefined;
  let radius: number = RING.radius;
  let raf = 0;
  /** What watches the pen for a heart, once it is loaded; `false` until it is asked for. */
  let watch: Watch | false | undefined = false;
  /** What the pen draws while that loads: told as soon as it has. */
  const early: Point[] = [];

  let wears = 0;
  /** The heart goes back into the dot: it shrinks to it (cursor.css), and the dot is there. */
  function unwear() {
    keep(null);
    ring.querySelector('.cursor-kept')?.classList.add('going');
    wears = window.setTimeout(() => {
      ring.querySelector('.cursor-kept')?.remove();
      ring.classList.remove('has-heart');
    }, WORN.goes);
  }
  /**
   * The cursor wears a heart in place of its dot, for `left` ms more: an outline as
   * heart-beat.ts keeps it.
   */
  function wear(outline: string, left: number) {
    if (!isKeepsake(outline)) return;
    const svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('viewBox', '0 0 100 100');
    svg.classList.add('cursor-kept');
    svg.append(document.createElementNS(SVG, 'path'));
    svg.firstElementChild?.setAttribute('d', outline);
    ring.querySelector('.cursor-kept')?.remove();
    ring.append(svg);
    ring.classList.add('has-heart');
    window.clearTimeout(wears);
    wears = window.setTimeout(unwear, left);
  }

  /** Loads what watches the pen: nothing of it is needed before the mouse moves. */
  function watchPen() {
    watch = undefined;
    const loading = import('./heart').then(({ watchHeart }) => {
      const loaded = watchHeart({
        pointer: () => (ring.hidden ? undefined : pointer),
        // The line is the heart's now: the trail gives up what it holds of it.
        lift(since) {
          let from = trail.length;
          while (from > 0 && (trail[from - 1]?.time ?? 0) >= since) from--;
          trail.length = from;
          pen = undefined;
        },
        keep(outline) {
          wear(outline, WORN.lasts);
          keep(worn(outline, Date.now() + WORN.lasts));
        },
      });
      for (const point of early.splice(0)) loaded.see(point);
      watch = loaded;
    });
    // Without it the cursor is a cursor still.
    loading.catch(() => {
      early.length = 0;
      watch = { see: () => undefined, down: () => undefined };
    });
  }

  function resize() {
    const density = Math.min(devicePixelRatio, 2);
    canvas.width = Math.round(innerWidth * density);
    canvas.height = Math.round(innerHeight * density);
    // (A phone's window is lower than `100vh` while the browser's bars are shown.)
    canvas.style.height = `${innerHeight}px`;
    context?.setTransform(density, 0, 0, density, 0, 0);
  }

  /** A stretch of the trail, or of its grain: `shift` pixels off the line, across and down. */
  function stretch(from: Dab, to: Dab, alpha: number, width: number, shift: number) {
    if (!context) return;
    context.globalAlpha = alpha;
    context.lineWidth = width;
    context.beginPath();
    context.moveTo(from.x + shift, from.y + shift);
    context.lineTo(to.x + shift, to.y + shift);
    context.stroke();
  }

  /** The ring follows the pointer, larger and drawn out along its way the faster it goes. */
  function follow() {
    if (!pointer) return false;
    const x = pointer.x - (before?.x ?? pointer.x);
    const y = pointer.y - (before?.y ?? pointer.y);
    before = { x: pointer.x, y: pointer.y };
    radius += (ringRadius(Math.hypot(x, y)) - radius) * RING.eases;
    line.setAttribute('r', radius.toFixed(2));
    const drawn = ringStretch(x, y);
    const place = `translate3d(${pointer.x}px, ${pointer.y}px, 0)`;
    ring.style.transform = drawn
      ? `${place} rotate(${drawn.angle}deg) scale(${drawn.along.toFixed(3)}, ${drawn.across.toFixed(3)}) rotate(${-drawn.angle}deg)`
      : place;
    // It moves, or has not yet come back to its size.
    return x !== 0 || y !== 0 || Math.abs(radius - RING.radius) > 0.01;
  }

  function paint() {
    if (!context) return;
    // The clock the dabs were timed by: a frame's own time may be a little behind it.
    const time = performance.now();
    const moving = follow();
    context.clearRect(0, 0, innerWidth, innerHeight);
    while (trail[0] && time - trail[0].time >= TRAIL.lasts) trail.shift();
    context.lineCap = 'round';
    context.lineJoin = 'round';
    context.strokeStyle = '#eaff00';
    let previous: Dab | undefined;
    for (const dab of trail) {
      const strength = dabStrength(dab, time);
      if (previous && !dab.starts && strength > 0) {
        stretch(previous, dab, strength * TRAIL.alpha, dab.width, 0);
        stretch(
          previous,
          dab,
          strength * TRAIL.grainAlpha,
          Math.max(1, dab.width * TRAIL.grainWidth),
          grainShift(dab.seed),
        );
      }
      previous = dab;
    }
    context.globalAlpha = 1;
    raf = trail.length > 0 || moving ? requestAnimationFrame(paint) : 0;
  }

  function hide() {
    ring.hidden = true;
    // The pen is lifted: where it comes down again, a new line starts.
    pen = undefined;
    document.documentElement.classList.remove('has-cursor');
  }

  window.addEventListener('resize', resize);
  resize();
  const still = stillWorn(kept(), Date.now());
  if (still) wear(still.outline, still.left);
  /** The pen goes on to a point, and the ring to `above` pixels over it. */
  function move(x: number, y: number, above = 0) {
    const point = { x, y, time: performance.now() };
    const dabs = strokeTo(pen, x, y, point.time);
    trail.push(...dabs);
    pen = dabs.at(-1);
    pointer = above ? { ...point, y: y - above } : point;
    // (The ring is placed at the next frame, with the stretch its speed gives it.)
    if (ring.style.transform === '') {
      ring.style.transform = `translate3d(${pointer.x}px, ${pointer.y}px, 0)`;
    }
    if (watch === false) watchPen();
    if (watch) watch.see(point);
    else early.push(point);
    if (!raf) raf = requestAnimationFrame(paint);
  }
  window.addEventListener(
    'pointermove',
    (event) => {
      // A finger is followed by its own events: these end where the page starts to scroll.
      if (event.pointerType === 'touch') return;
      if (
        event.pointerType !== 'mouse' ||
        !mouse.matches ||
        calm.matches ||
        document.querySelector('dialog[open]')
      ) {
        hide();
        return;
      }
      ring.hidden = false;
      document.documentElement.classList.add('has-cursor');
      const target = event.target instanceof Element ? event.target : null;
      ring.classList.toggle(
        'over-link',
        !!target?.closest('a, button, input, summary, [data-press]'),
      );
      move(event.clientX, event.clientY);
    },
    { passive: true },
  );
  function touch(event: TouchEvent) {
    const [finger, second] = event.touches;
    // Two fingers change the size of the page: they draw nothing.
    if (!finger || second || calm.matches || document.querySelector('dialog[open]')) {
      hide();
      return;
    }
    if (event.type === 'touchstart') {
      // Another line, wherever the last one ended.
      hide();
      early.length = 0;
      if (watch) watch.down();
    }
    const wearing = ring.classList.contains('has-heart');
    if (wearing) {
      ring.hidden = false;
      document.documentElement.classList.add('has-cursor');
    }
    move(finger.clientX, finger.clientY, wearing ? ABOVE_FINGER : 0);
  }
  for (const type of ['touchstart', 'touchmove', 'touchend', 'touchcancel'] as const) {
    window.addEventListener(type, touch, { passive: true });
  }
  document.documentElement.addEventListener('pointerleave', hide);
  window.addEventListener('blur', hide);
  window.addEventListener('keydown', hide);
  for (const preference of [calm, mouse]) {
    preference.addEventListener('change', () => {
      trail.length = 0;
      hide();
    });
  }
}
