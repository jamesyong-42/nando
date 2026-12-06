import { media, REDUCED_MOTION } from './lib/preferences';

// Entry point for /playground/. Each parallax frame pans and tilts its image with the
// pointer; keyboard focus shows the effect at a fixed position. The lens study is a
// WebGL scene (src/webgl/scenes/lens-frame).

const reduced = media(REDUCED_MOTION);
for (const frame of document.querySelectorAll<HTMLElement>('.lab-frame:not(.lab-lens)')) {
  const move = (x: number, y: number) => {
    if (reduced.matches) return;
    frame.style.setProperty('--pan', `${38 + 24 * y}%`);
    frame.style.setProperty('--tilt', `${(x - 0.5) * 4}deg`);
  };
  frame.addEventListener('pointermove', (event) => {
    const rect = frame.getBoundingClientRect();
    move((event.clientX - rect.left) / rect.width, (event.clientY - rect.top) / rect.height);
  });
  frame.addEventListener('pointerleave', () => move(0.5, 0.5));
  frame.addEventListener('focus', () => move(0.75, 1));
  frame.addEventListener('blur', () => move(0.5, 0.5));
}
