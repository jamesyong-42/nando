import { cardEffects } from './lib/card-effects';
import { media } from './lib/preferences';
import { Spring } from './lib/spring';
import { isOver, leanAt, TILT_PROPERTIES, tiltStyle } from './lib/tilt';
import { tuned } from './tuning';

/** How quickly a card follows the pointer (radians per second), and how far it swings past. */
const FOLLOW = 9;
const SWING = 0.7;
/** Closer than this to its target, and slower than this per second, a spring is at rest. */
const REST = 0.002;
const REST_SPEED = 0.02;
/** The frame time assumed when the loop wakes, and the longest one it accepts (seconds). */
const FIRST_FRAME = 1 / 60;
const LONGEST_FRAME = 1 / 20;

interface Card {
  link: HTMLElement;
  /** Keeps its place while the frame inside it leans, so it is what the pointer is measured on. */
  surface: HTMLElement;
  leanX: Spring;
  leanY: Spring;
  hover: Spring;
  /** The pointer is on the card. */
  held: boolean;
  /** The card's longer side, in CSS pixels. */
  size: number;
}

/**
 * The cards that lean, and in each the part that keeps its place while the frame inside
 * it leans: the home gallery's featured cards, the side works, and a case study's pictures and loops
 * (`data-lean`, see lib/panel-effects.ts), whether or not a canvas redraws them.
 */
const CARDS = [
  { card: '.featured-work .project-card', surface: '.card-surface' },
  { card: '.case-panels .panel[data-lean]', surface: '.panel-content' },
  { card: '.work[data-lean]', surface: '.work-picture' },
] as const;

/**
 * Cards lean in 3D under the pointer (see lib/tilt). Mouse and trackpad only, stopped
 * by a reduced-motion preference and by `?hover=` without `tilt`.
 */
export function setupCardTilt() {
  if (!cardEffects(location.search).has('tilt')) return;
  const allowed = media(
    '(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)',
  );
  /** Cards that are held or still swinging back. */
  const live = new Set<Card>();
  let pointer: { x: number; y: number } | undefined;
  let raf = 0;
  let last = 0;

  function clear(card: Card) {
    for (const property of TILT_PROPERTIES) card.link.style.removeProperty(property);
    delete card.link.dataset.tilt;
  }

  function frame(now: number) {
    const seconds = Math.min((now - last) / 1000, LONGEST_FRAME);
    last = now;
    // Measure first, then write, so the browser lays out once per frame.
    const measured = [...live].map((card) => ({
      card,
      box: card.held && pointer ? card.surface.getBoundingClientRect() : undefined,
    }));
    let moving = false;
    const bounce = tuned('bounce');
    const strength = tuned('tilt');
    for (const { card, box } of measured) {
      // The page can scroll a card out from under a pointer that has not moved.
      const on = box && pointer && isOver(pointer.x, pointer.y, box) ? box : undefined;
      const lean = on && pointer ? leanAt(pointer.x, pointer.y, on) : { x: 0, y: 0 };
      if (on) card.size = Math.max(on.width, on.height);
      card.leanX.step(lean.x, seconds, bounce);
      card.leanY.step(lean.y, seconds, bounce);
      card.hover.step(on ? 1 : 0, seconds);
      const resting = [
        card.leanX.settle(lean.x, REST, REST_SPEED),
        card.leanY.settle(lean.y, REST, REST_SPEED),
        card.hover.settle(on ? 1 : 0, REST, REST_SPEED),
      ].every(Boolean);
      if (resting && !on) {
        clear(card);
        if (!card.held) live.delete(card);
        continue;
      }
      const style = tiltStyle(
        { x: card.leanX.value, y: card.leanY.value },
        card.hover.value,
        card.size,
        strength,
      );
      for (const [property, value] of Object.entries(style)) {
        card.link.style.setProperty(property, value);
      }
      card.link.dataset.tilt = '';
      if (!resting) moving = true;
    }
    raf = moving ? requestAnimationFrame(frame) : 0;
  }

  function wake() {
    if (raf) return;
    last = performance.now() - FIRST_FRAME * 1000;
    raf = requestAnimationFrame(frame);
  }

  for (const kind of CARDS) {
    for (const link of document.querySelectorAll<HTMLElement>(kind.card)) {
      const surface = link.querySelector<HTMLElement>(kind.surface);
      if (!surface) continue;
      const card: Card = {
        link,
        surface,
        leanX: new Spring(FOLLOW, SWING),
        leanY: new Spring(FOLLOW, SWING),
        hover: new Spring(FOLLOW, 1),
        held: false,
        size: 0,
      };
      const follow = (event: PointerEvent) => {
        if (!allowed.matches || event.pointerType === 'touch') return;
        pointer = { x: event.clientX, y: event.clientY };
        card.held = true;
        live.add(card);
        wake();
      };
      link.addEventListener('pointerenter', follow);
      link.addEventListener('pointermove', follow, { passive: true });
      link.addEventListener('pointerleave', () => {
        card.held = false;
        wake();
      });
    }
  }
  window.addEventListener(
    'scroll',
    () => {
      if (live.size > 0) wake();
    },
    { passive: true },
  );
  allowed.addEventListener('change', () => {
    if (allowed.matches) return;
    for (const card of live) {
      card.held = false;
      for (const spring of [card.leanX, card.leanY, card.hover])
        spring.settle(0, Infinity, Infinity);
      clear(card);
    }
    live.clear();
  });
}
