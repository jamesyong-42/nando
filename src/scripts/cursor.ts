interface Point {
  x: number;
  y: number;
  time: number;
}

// The heart gesture has two upper lobes, a central cleft and one lower point.
function isHeart(points: Point[]) {
  if (points.length < 24) return false;
  const xs = points.map((p) => p.x),
    ys = points.map((p) => p.y);
  const left = Math.min(...xs),
    right = Math.max(...xs),
    top = Math.min(...ys),
    bottom = Math.max(...ys);
  const width = right - left,
    height = bottom - top,
    middle = (left + right) / 2;
  const start = points[0],
    end = points[points.length - 1];
  if (width < 100 || height < 100 || width / height < 0.65 || width / height > 1.7) return false;
  if (Math.hypot(end.x - start.x, end.y - start.y) > 0.23 * Math.hypot(width, height)) return false;
  const crown = points.filter((p) => p.y < top + 0.13 * height);
  const center = points.filter((p) => Math.abs(p.x - middle) < width * 0.07);
  const base = points.filter((p) => p.y > bottom - 0.06 * height);
  return (
    crown.some((p) => p.x < middle - 0.12 * width) &&
    crown.some((p) => p.x > middle + 0.12 * width) &&
    center.some((p) => p.y > top + height * 0.08 && p.y < top + height * 0.48) &&
    base.every((p) => Math.abs(p.x - middle) < width * 0.22)
  );
}

export function setupCursor() {
  const preference = matchMedia(
    '(pointer: fine) and (hover: hover) and (prefers-reduced-motion: no-preference)',
  );
  if (!preference.matches) return;
  const canvas = document.createElement('canvas');
  canvas.className = 'cursor-trail';
  canvas.setAttribute('aria-hidden', 'true');
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const context = ctx;
  const ring = document.createElement('div');
  ring.className = 'cursor-ring';
  ring.setAttribute('aria-hidden', 'true');
  const message = document.createElement('div');
  message.className = 'heart-message';
  message.textContent = 'I LUV U 2!';
  message.setAttribute('aria-hidden', 'true');
  document.body.append(canvas, ring, message);
  const trail: Point[] = [];
  let gesture: Point[] = [];
  let raf = 0,
    idle = 0,
    lastHeart = -5000;
  function resize() {
    const density = Math.min(devicePixelRatio, 2);
    canvas.width = Math.round(innerWidth * density);
    canvas.height = Math.round(innerHeight * density);
    context.setTransform(density, 0, 0, density, 0, 0);
  }
  function paint(time: number) {
    context.clearRect(0, 0, innerWidth, innerHeight);
    while (trail.length && time - trail[0].time > 1600) trail.shift();
    context.lineCap = 'round';
    context.strokeStyle = '#eaff00';
    for (let i = 1; i < trail.length; i++) {
      const from = trail[i - 1],
        to = trail[i];
      if (to.time - from.time > 140 || Math.hypot(to.x - from.x, to.y - from.y) > 160) continue;
      context.globalAlpha = Math.max(0, 1 - (time - to.time) / 1600) * 0.68;
      context.lineWidth = 2.5 * context.globalAlpha + 0.5;
      context.beginPath();
      context.moveTo(from.x, from.y);
      context.lineTo(to.x, to.y);
      context.stroke();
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
      const time = performance.now(),
        point = { x: event.clientX, y: event.clientY, time };
      ring.hidden = false;
      document.documentElement.classList.add('has-cursor');
      ring.style.transform = `translate3d(${point.x}px, ${point.y}px, 0)`;
      const target = event.target as Element | null;
      ring.classList.toggle('over-link', !!target?.closest('a, button, input, summary'));
      trail.push(point);
      gesture.push(point);
      if (gesture.length > 1600) gesture.shift();
      if (!raf) raf = requestAnimationFrame(paint);
      clearTimeout(idle);
      idle = window.setTimeout(() => {
        if (time - lastHeart > 4000 && isHeart(gesture)) {
          lastHeart = time;
          message.classList.add('visible');
          window.setTimeout(() => message.classList.remove('visible'), 2000);
        }
        gesture = [];
      }, 300);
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
