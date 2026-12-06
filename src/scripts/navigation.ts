// A fresh scroll gesture at the end continues the original vertical reading order.
// Links remain the normal keyboard and no-script navigation path.
export function setupPageNavigation() {
  const next = document.querySelector<HTMLAnchorElement>('.neighbors a[rel="next"]');
  if (!next || !matchMedia('(hover: hover) and (pointer: fine)').matches) return;
  let lastWheel = 0,
    distance = 0,
    armed = false;
  function atEnd() {
    return Math.ceil(scrollY + innerHeight) >= document.documentElement.scrollHeight - 2;
  }
  window.addEventListener(
    'wheel',
    (event) => {
      const now = performance.now(),
        fresh = now - lastWheel > 250;
      lastWheel = now;
      if (
        event.ctrlKey ||
        event.deltaY <= 0 ||
        !atEnd() ||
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
      distance +=
        event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? innerHeight : 1);
      if (distance > 90) {
        armed = false;
        location.assign(next.href);
      }
    },
    { passive: true },
  );
}

export function setupDraggableLabels() {
  document.querySelectorAll<HTMLButtonElement>('.draggable-label').forEach((label) => {
    let x = 0,
      y = 0,
      startX = 0,
      startY = 0;
    function move(toX: number, toY: number) {
      const rect = label.getBoundingClientRect();
      x = Math.min(innerWidth - rect.right + x, Math.max(x - rect.left, toX));
      y = Math.min(innerHeight - rect.bottom + y, Math.max(y - rect.top, toY));
      label.style.transform = `translate(${x}px, ${y}px)`;
    }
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
      const offsets: Record<string, [number, number]> = {
        ArrowLeft: [-12, 0],
        ArrowRight: [12, 0],
        ArrowUp: [0, -12],
        ArrowDown: [0, 12],
      };
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        move(0, 0);
      }
      const delta = offsets[event.key];
      if (delta) {
        event.preventDefault();
        move(x + delta[0], y + delta[1]);
      }
    });
  });
}
