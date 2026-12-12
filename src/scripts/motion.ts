import type { Motion } from '../lib/schema';
import { INNER_PROPERTIES, innerAt, innerShift, innerStyle, lateBy } from './lib/inner-parallax';
import { motionProgress, motionStyle, parseMotion } from './lib/scroll-motion';
import { media } from './lib/preferences';
import { tuned } from './tuning';

/** Under this the page counts as at rest again, in px (see `lateBy`). */
const STILL = 0.5;

interface Entry {
  stage: HTMLElement;
  motion: Motion | undefined;
  inner: boolean;
}

/**
 * Scroll-linked motion for elements in a composition, stopped by a reduced-motion
 * preference:
 * - `data-motion`: Readymag's parallax, which moves the whole element (desktop only).
 * - `data-inner-parallax`: the media drifts inside its frame (see lib/inner-parallax).
 * Elements are measured only while they are near the viewport, all in one pass per
 * frame, so the two kinds of motion stay in step.
 */
export function setupScrollMotion() {
  const outerAllowed = media('(min-width: 701px) and (prefers-reduced-motion: no-preference)');
  const innerAllowed = media('(prefers-reduced-motion: no-preference)');
  const entries = new Map<HTMLElement, Entry>();
  const nearby = new Set<HTMLElement>();
  let scheduled = 0;
  /** Where the page was at the last frame, when that was, and how late a paint may be. */
  let scrolled = window.scrollY;
  let drawn = 0;
  let late = 0;

  function draw(time: number) {
    scheduled = 0;
    const outer = outerAllowed.matches;
    const inner = innerAllowed.matches;
    // As strong as the page says (the editor's sliders change it while it runs).
    const drift = innerAt(tuned('drift'));
    late = lateBy(late, window.scrollY - scrolled, drawn ? time - drawn : 0);
    scrolled = window.scrollY;
    drawn = time;
    // Measure everything first, then write, so the browser lays out once per frame.
    const updates = [...nearby].flatMap((element) => {
      const entry = entries.get(element);
      if (!entry) return [];
      const rect = element.getBoundingClientRect();
      const style: Record<string, string> = {};
      let moveY = 0;
      if (outer && entry.motion) {
        const scale = entry.stage.clientWidth / 1024;
        const progress = motionProgress(entry.motion, {
          elementTop: rect.top + window.scrollY,
          scrollY: window.scrollY,
          viewportHeight: innerHeight,
          scale,
        });
        Object.assign(style, motionStyle(entry.motion, scale, progress, devicePixelRatio));
        moveY = (entry.motion.y ?? 0) * scale * progress;
      }
      if (entry.inner && inner) {
        // Where the card is drawn, including the outer motion computed above.
        Object.assign(
          style,
          innerStyle(
            innerShift(rect.top + moveY, rect.height, innerHeight, late, drift),
            drift.scale,
          ),
        );
      }
      return [{ element, style, clear: entry.inner && !inner }];
    });
    for (const { element, style, clear } of updates) {
      for (const [property, value] of Object.entries(style))
        element.style.setProperty(property, value);
      if (clear) for (const property of INNER_PROPERTIES) element.style.removeProperty(property);
    }
    // After a fast scroll the media is let go over a few frames more.
    if (inner && late > STILL) schedule();
    else late = 0;
  }

  function schedule() {
    if (!scheduled) scheduled = requestAnimationFrame(draw);
  }

  const observer = new IntersectionObserver(
    (records) => {
      for (const record of records) {
        const element = record.target as HTMLElement;
        if (record.isIntersecting) nearby.add(element);
        else nearby.delete(element);
      }
      schedule();
    },
    { rootMargin: '90% 140%' },
  );

  for (const element of document.querySelectorAll<HTMLElement>(
    '.composition :is([data-motion], [data-inner-parallax])',
  )) {
    const stage = element.closest<HTMLElement>('.composition');
    const motion = parseMotion(element.dataset.motion);
    const inner = element.hasAttribute('data-inner-parallax');
    if (stage && (motion || inner)) {
      entries.set(element, { stage, motion, inner });
      observer.observe(element);
    }
  }
  window.addEventListener(
    'scroll',
    () => {
      if (outerAllowed.matches || innerAllowed.matches) schedule();
    },
    { passive: true },
  );
  window.addEventListener('resize', schedule);
  outerAllowed.addEventListener('change', schedule);
  innerAllowed.addEventListener('change', schedule);
}
