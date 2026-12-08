import { media } from './lib/preferences';

/**
 * A fresh scroll gesture at the end of a page continues to the next page, matching
 * the original vertical reading order. Links remain the keyboard and no-JS path.
 * Where the wash runs (src/webgl/scenes/wash), scrolling on through its runway does
 * this instead.
 */
export function setupPageNavigation() {
  const next = document.querySelector<HTMLAnchorElement>(
    '.neighbors a[rel="next"], a[data-wash-onward]',
  );
  if (!next || !media('(hover: hover) and (pointer: fine)').matches) return;
  let lastWheel = 0;
  let distance = 0;
  let armed = false;
  const atEnd = () => Math.ceil(scrollY + innerHeight) >= document.documentElement.scrollHeight - 2;
  window.addEventListener(
    'wheel',
    (event) => {
      const now = performance.now();
      const fresh = now - lastWheel > 250;
      lastWheel = now;
      if (
        event.ctrlKey ||
        event.deltaY <= 0 ||
        !atEnd() ||
        'washRunway' in document.documentElement.dataset ||
        document.querySelector('dialog[open]')
      ) {
        armed = false;
        distance = 0;
        return;
      }
      if (fresh) {
        armed = true;
        distance = 0;
      }
      if (!armed) return;
      const lineHeight = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? innerHeight : 1;
      distance += event.deltaY * lineHeight;
      if (distance > 90) {
        armed = false;
        location.assign(next.href);
      }
    },
    { passive: true },
  );
}

const ARROW_OFFSETS: Partial<Record<string, readonly [number, number]>> = {
  ArrowLeft: [-12, 0],
  ArrowRight: [12, 0],
  ArrowUp: [0, -12],
  ArrowDown: [0, 12],
};

/** Category labels that can be dragged around the viewport, or nudged with arrow keys. */
export function setupDraggableLabels() {
  for (const label of document.querySelectorAll<HTMLButtonElement>('.draggable-label')) {
    let x = 0;
    let y = 0;
    let startX = 0;
    let startY = 0;
    const move = (toX: number, toY: number) => {
      const rect = label.getBoundingClientRect();
      x = Math.min(innerWidth - rect.right + x, Math.max(x - rect.left, toX));
      y = Math.min(innerHeight - rect.bottom + y, Math.max(y - rect.top, toY));
      label.style.transform = `translate(${x}px, ${y}px)`;
    };
    label.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      label.setPointerCapture(event.pointerId);
      startX = event.clientX - x;
      startY = event.clientY - y;
    });
    label.addEventListener('pointermove', (event) => {
      if (label.hasPointerCapture(event.pointerId))
        move(event.clientX - startX, event.clientY - startY);
    });
    label.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        move(0, 0);
      }
      const delta = ARROW_OFFSETS[event.key];
      if (delta) {
        event.preventDefault();
        move(x + delta[0], y + delta[1]);
      }
    });
  }
}
