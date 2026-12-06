import type { Motion } from '../lib/schema';
import { motionProgress, motionStyle, parseMotion } from './lib/scroll-motion';
import { media } from './lib/preferences';

/**
 * Scroll-linked parallax for elements with `data-motion` (desktop only, and only
 * without a reduced-motion preference). Elements are measured only while they are
 * near the viewport.
 */
export function setupScrollMotion() {
  const allowed = media('(min-width: 701px) and (prefers-reduced-motion: no-preference)');
  const motions = new Map<HTMLElement, { stage: HTMLElement; motion: Motion }>();
  const nearby = new Set<HTMLElement>();
  let scheduled = 0;

  function draw() {
    scheduled = 0;
    if (!allowed.matches) return;
    // Measure everything first, then write, so the browser lays out once per frame.
    const updates = [...nearby].flatMap((element) => {
      const entry = motions.get(element);
      if (!entry) return [];
      const scale = entry.stage.clientWidth / 1024;
      const progress = motionProgress(entry.motion, {
        elementTop: element.getBoundingClientRect().top + window.scrollY,
        scrollY: window.scrollY,
        viewportHeight: innerHeight,
        scale,
      });
      return [{ element, style: motionStyle(entry.motion, scale, progress) }];
    });
    for (const { element, style } of updates) {
      for (const [property, value] of Object.entries(style))
        element.style.setProperty(property, value);
    }
  }

  function schedule() {
    if (!scheduled && allowed.matches) scheduled = requestAnimationFrame(draw);
  }

  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const element = entry.target as HTMLElement;
        if (entry.isIntersecting) nearby.add(element);
        else nearby.delete(element);
      }
      schedule();
    },
    { rootMargin: '90% 140%' },
  );

  for (const element of document.querySelectorAll<HTMLElement>('.composition [data-motion]')) {
    const stage = element.closest<HTMLElement>('.composition');
    const motion = parseMotion(element.dataset.motion);
    if (stage && motion) {
      motions.set(element, { stage, motion });
      observer.observe(element);
    }
  }
  window.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', schedule);
  allowed.addEventListener('change', schedule);
}
