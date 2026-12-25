import { DURATION, LINE_GAP } from '../webgl/scenes/text/arrival';
import { media, PHONE, REDUCED_MOTION } from './lib/preferences';
import { RISE, riseAt } from './lib/rise';

/** Where `?rise=off` is kept for the pages that follow in this tab. */
const KEPT = 'rise';

function declined(): boolean {
  const query = new URLSearchParams(location.search).get(KEPT);
  try {
    if (query) sessionStorage.setItem(KEPT, query);
    return (query ?? sessionStorage.getItem(KEPT)) === 'off';
  } catch {
    return query === 'off';
  }
}

/** Whether the browser may still bring this page back to where the visitor left it. */
function returning(): boolean {
  if (document.readyState === 'complete') return false;
  const [entry] = performance.getEntriesByType('navigation');
  return entry instanceof PerformanceNavigationTiming && entry.type !== 'navigate';
}

/**
 * A case study's pictures and videos come up a little as they appear (`data-rise`, see
 * `rises` in src/lib/panel-effects.ts), at the pace of the text that arrives beside them:
 * once each, one after another where several come in together. What is in the window when
 * the page opens is there already, as its text is, and so is what was scrolled past.
 *
 * The panel itself is moved (`translate`). Its travel with the scroll is on its content,
 * and its lean on the frame in that, so the three never meet.
 */
export function setupRise() {
  const phone = media(PHONE);
  const calm = media(REDUCED_MOTION);
  if (calm.matches || declined()) return;
  const canvas = phone.matches ? 'phone' : 'desktop';
  const stage = document.querySelector<HTMLElement>('.case-composition');
  const panels = document.querySelectorAll<HTMLElement>(`.panel[data-rise~="${canvas}"]`);
  if (!stage || panels.length === 0) return;
  const reach = () =>
    (stage.clientWidth / (phone.matches ? 320 : 1024)) * RISE[phone.matches ? 'phone' : 'desktop'];

  /** Panels under way, and when each started (seconds; none until its first frame). */
  const rising = new Map<HTMLElement, number | undefined>();
  const waiting = new Set<HTMLElement>();
  let last = -Infinity;
  let raf = 0;

  const put = (panel: HTMLElement, below: number) => {
    panel.style.translate = below ? `0 ${below}px` : '';
  };

  function frame(time: number) {
    const now = time / 1000;
    const whole = reach();
    for (const [panel, started] of rising) {
      const start = started ?? (last = Math.max(now, last + LINE_GAP));
      rising.set(panel, start);
      put(panel, riseAt(now - start, whole, devicePixelRatio));
      if (now - start >= DURATION) rising.delete(panel);
    }
    raf = rising.size > 0 ? requestAnimationFrame(frame) : 0;
  }

  const observer = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting, boundingClientRect: box } of entries) {
      const panel = target.closest<HTMLElement>('.panel');
      if (!panel) continue;
      const first = !waiting.has(panel);
      if (!isIntersecting && box.bottom > 0) {
        // Still to come.
        waiting.add(panel);
        put(panel, riseAt(0, reach(), devicePixelRatio));
        continue;
      }
      observer.unobserve(target);
      waiting.delete(panel);
      // There from the start, or come upon from below.
      if (first || returning() || (box.top < 0 && box.bottom < innerHeight)) put(panel, 0);
      else rising.set(panel, undefined);
    }
    if (rising.size > 0 && !raf) raf = requestAnimationFrame(frame);
  });
  // (What shows is the content, wherever its travel has it.)
  for (const panel of panels) {
    const content = panel.querySelector('.panel-content');
    if (content) observer.observe(content);
  }

  calm.addEventListener('change', () => {
    observer.disconnect();
    cancelAnimationFrame(raf);
    rising.clear();
    for (const panel of panels) put(panel, 0);
  });
}
