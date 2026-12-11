import { isKeepsake, stillWorn, worn, WORN } from './lib/heart-beat';
import type { Point } from './lib/heart-gesture';
import { media } from './lib/preferences';

const TRAIL_LIFETIME = 1600;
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

/**
 * Replaces the mouse cursor with an acid-green ring and a fading trail. The trail is a
 * pen: when the visitor draws a heart with it, the page answers, and the cursor wears
 * that heart for a while, on whatever page, before it is its dot again
 * (src/scripts/heart.ts, which watches the pen and is loaded once the mouse has moved).
 * Mouse only; disabled for touch, reduced motion and forced colours (see cursor.css).
 */
export function setupCursor() {
  const preference = media(
    '(pointer: fine) and (hover: hover) and (prefers-reduced-motion: no-preference)',
  );
  if (!preference.matches) return;
  const canvas = document.createElement('canvas');
  canvas.className = 'cursor-trail';
  canvas.setAttribute('aria-hidden', 'true');
  const context = canvas.getContext('2d');
  if (!context) return;
  const ring = document.createElement('div');
  ring.className = 'cursor-ring';
  ring.setAttribute('aria-hidden', 'true');
  document.body.append(canvas, ring);

  const trail: Point[] = [];
  let pointer: Point | undefined;
  let raf = 0;
  /** What watches the pen for a heart, once it is loaded; `false` until it is asked for. */
  let watch: ((point: Point) => void) | false | undefined = false;
  /** What the pen draws while that loads: told as soon as it has. */
  const early: Point[] = [];

  let wears = 0;
  /** The heart goes back into the dot: it shrinks to it (cursor.css), and the dot is there. */
  function unwear() {
    keep(null);
    ring.firstElementChild?.classList.add('going');
    wears = window.setTimeout(() => {
      ring.replaceChildren();
      ring.classList.remove('has-heart');
    }, WORN.goes);
  }
  /**
   * The cursor wears a heart in place of its dot, for `left` ms more: an outline as
   * heart-beat.ts keeps it.
   */
  function wear(outline: string, left: number) {
    if (!isKeepsake(outline)) return;
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 100 100');
    svg.classList.add('cursor-kept');
    svg.append(document.createElementNS('http://www.w3.org/2000/svg', 'path'));
    svg.firstElementChild?.setAttribute('d', outline);
    ring.replaceChildren(svg);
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
        },
        keep(outline) {
          wear(outline, WORN.lasts);
          keep(worn(outline, Date.now() + WORN.lasts));
        },
      });
      for (const point of early.splice(0)) loaded(point);
      watch = loaded;
    });
    // Without it the cursor is a cursor still.
    loading.catch(() => {
      early.length = 0;
      watch = () => undefined;
    });
  }

  function resize() {
    const density = Math.min(devicePixelRatio, 2);
    canvas.width = Math.round(innerWidth * density);
    canvas.height = Math.round(innerHeight * density);
    context?.setTransform(density, 0, 0, density, 0, 0);
  }

  function paint(time: number) {
    if (!context) return;
    context.clearRect(0, 0, innerWidth, innerHeight);
    while (trail[0] && time - trail[0].time > TRAIL_LIFETIME) trail.shift();
    context.lineCap = 'round';
    context.strokeStyle = '#eaff00';
    let previous: Point | undefined;
    for (const point of trail) {
      const joined =
        previous &&
        point.time - previous.time <= 140 &&
        Math.hypot(point.x - previous.x, point.y - previous.y) <= 160;
      if (previous && joined) {
        context.globalAlpha = Math.max(0, 1 - (time - point.time) / TRAIL_LIFETIME) * 0.68;
        context.lineWidth = 2.5 * context.globalAlpha + 0.5;
        context.beginPath();
        context.moveTo(previous.x, previous.y);
        context.lineTo(point.x, point.y);
        context.stroke();
      }
      previous = point;
    }
    context.globalAlpha = 1;
    raf = trail.length ? requestAnimationFrame(paint) : 0;
  }

  function hide() {
    ring.hidden = true;
    document.documentElement.classList.remove('has-cursor');
  }

  window.addEventListener('resize', resize);
  resize();
  const still = stillWorn(kept(), Date.now());
  if (still) wear(still.outline, still.left);
  window.addEventListener(
    'pointermove',
    (event) => {
      if (
        event.pointerType !== 'mouse' ||
        !preference.matches ||
        document.querySelector('dialog[open]')
      ) {
        hide();
        return;
      }
      const time = performance.now();
      const point = { x: event.clientX, y: event.clientY, time };
      ring.hidden = false;
      document.documentElement.classList.add('has-cursor');
      ring.style.transform = `translate3d(${point.x}px, ${point.y}px, 0)`;
      const target = event.target instanceof Element ? event.target : null;
      ring.classList.toggle(
        'over-link',
        !!target?.closest('a, button, input, summary, [data-press]'),
      );
      trail.push(point);
      pointer = point;
      if (watch === false) watchPen();
      if (watch) watch(point);
      else early.push(point);
      if (!raf) raf = requestAnimationFrame(paint);
    },
    { passive: true },
  );
  document.documentElement.addEventListener('pointerleave', hide);
  window.addEventListener('blur', hide);
  window.addEventListener('keydown', hide);
  preference.addEventListener('change', () => {
    if (!preference.matches) {
      trail.length = 0;
      hide();
    }
  });
}
