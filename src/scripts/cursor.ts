import { isHeart, type Point } from './lib/heart-gesture';
import { media } from './lib/preferences';

const TRAIL_LIFETIME = 1600;

/**
 * Replaces the mouse cursor with an acid-green ring and a fading trail, and shows
 * "I LUV U 2!" when the visitor draws a heart. Mouse only; disabled for touch,
 * reduced motion and forced colours (see cursor.css).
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
  const message = document.createElement('div');
  message.className = 'heart-message';
  message.textContent = 'I LUV U 2!';
  message.setAttribute('aria-hidden', 'true');
  document.body.append(canvas, ring, message);

  const trail: Point[] = [];
  let gesture: Point[] = [];
  let raf = 0;
  let idle = 0;
  let lastHeart = -5000;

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
