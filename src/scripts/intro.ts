import { media, REDUCED_MOTION } from './lib/preferences';

// Entry point for the opening spread (src/components/Intro.astro). While the visitor
// scrolls into the gallery, the type fades and lifts and the signature zooms through.

const hero = document.querySelector<HTMLElement>('.intro-hero');
if (hero) {
  const reduce = media(REDUCED_MOTION);
  let pending = false;
  const draw = () => {
    pending = false;
    const bounds = hero.getBoundingClientRect();
    const progress = reduce.matches ? 0 : Math.min(1, Math.max(0, -bounds.top / bounds.height));
    hero.style.setProperty('--intro-leave', String(progress));
    hero.style.setProperty('--intro-fade', String(1 - progress));
    hero.style.setProperty('--intro-lift', `${-5 * progress}vw`);
    hero.style.setProperty('--signature-scale', String(1 + 39 * progress * progress));
    hero.style.setProperty('--signature-opacity', String(Math.max(0, 1 - progress * 1.7)));
  };
  const schedule = () => {
    if (!pending) {
      pending = true;
      requestAnimationFrame(draw);
    }
  };
  draw();
  window.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', schedule);
  reduce.addEventListener('change', schedule);
}
