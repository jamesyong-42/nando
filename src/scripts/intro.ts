import { introMotion, LOGO_GROWTH, phoneIntroMotion } from './lib/intro-motion';
import { media, PHONE, REDUCED_MOTION } from './lib/preferences';

// Entry point for the opening spread (src/components/Intro.astro). As the visitor
// scrolls on into the gallery, the lettering, the statement and the word "Scroll" are
// held where they are and fade, one after another, and the signature grows through the
// window as it fades: the original's motion, stretch for stretch (lib/intro-motion.ts).
// The holding is the browser's own (`position: sticky`, intro.css), so it cannot lag
// behind the scroll; this only says for how long, and how far each has gone.

const hero = document.querySelector<HTMLElement>('.intro-hero');
const canvas = hero?.querySelector<HTMLElement>('.intro-canvas');
if (hero && canvas) {
  const reduce = media(REDUCED_MOTION);
  const phone = media(PHONE);
  const pins = new Map(
    [...hero.querySelectorAll<HTMLElement>('[data-pin]')].map((pin) => [pin.dataset.pin, pin]),
  );
  /** How visible a held text is (1…0), and how far the page scrolls with it held (px). */
  const setPin = (name: string, fade: number, hold: number) => {
    const pin = pins.get(name);
    pin?.style.setProperty('--fade', String(fade));
    pin?.style.setProperty('--hold', `${hold}px`);
  };
  let pending = false;
  const draw = () => {
    pending = false;
    const bounds = hero.getBoundingClientRect();
    const scrolled = reduce.matches ? 0 : -bounds.top;
    if (phone.matches) {
      // Phones read the spread while it scrolls: nothing is held, and it leaves slowly.
      const motion = phoneIntroMotion(scrolled / bounds.height);
      delete hero.dataset.pinned;
      for (const name of ['type', 'copy']) setPin(name, motion.fade, 0);
      setPin('label', 1, 0);
      hero.style.setProperty('--intro-lift', `${motion.lift}vw`);
      hero.style.setProperty('--intro-leave', String(1 - motion.fade));
      hero.style.setProperty('--signature-scale', String(motion.logoScale));
      hero.style.setProperty('--signature-opacity', String(motion.logoOpacity));
      return;
    }
    const motion = introMotion(scrolled, canvas.clientWidth / 1024);
    if (reduce.matches) delete hero.dataset.pinned;
    else hero.dataset.pinned = '';
    setPin('type', 1 - motion.type, motion.holds.type);
    setPin('copy', 1 - motion.copy, motion.holds.copy);
    setPin('label', 1 - motion.label, motion.holds.label);
    hero.style.setProperty('--intro-lift', '0px');
    hero.style.setProperty('--intro-leave', String(motion.worn));
    hero.style.setProperty('--signature-scale', String(1 + (LOGO_GROWTH - 1) * motion.logo));
    hero.style.setProperty('--signature-opacity', String(1 - motion.logo));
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
  phone.addEventListener('change', schedule);
}
