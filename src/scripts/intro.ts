import { setupGate } from './gate';
import { introMotion, menuShown, phoneIntroMotion } from './lib/intro-motion';
import { media, PHONE, REDUCED_MOTION, still } from './lib/preferences';

// Entry point for the opening spread (src/components/Intro.astro). As the visitor
// scrolls on into the gallery, the lettering, with the signature that lies on it, and
// the statement are held where they are and fade, one after another: the original's
// motion for its texts, stretch for stretch (lib/intro-motion.ts). How far the lettering
// has gone (`--intro-leave`) is also what wears it, and the signature, back to lines.
// The holding is the browser's own (`position: sticky`, intro.css), so it cannot lag
// behind the scroll; this only says for how long, and how far each has gone. The menu
// comes in where it stands as they leave (`--shown`, intro.css).

if (!still()) setupGate();

const hero = document.querySelector<HTMLElement>('.intro-hero');
const canvas = hero?.querySelector<HTMLElement>('.intro-canvas');
if (hero && canvas && !still()) {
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
  const menu = document.querySelector<HTMLElement>('.gallery-nav');
  const setMenu = (shown: number) => {
    menu?.style.setProperty('--shown', String(shown));
    menu?.toggleAttribute('data-away', shown < 0.5);
  };
  let pending = false;
  const draw = () => {
    pending = false;
    const bounds = hero.getBoundingClientRect();
    const scrolled = reduce.matches ? 0 : -bounds.top;
    if (phone.matches) {
      // Phones read the spread while it scrolls: nothing is held, and it leaves slowly.
      const motion = phoneIntroMotion(scrolled / bounds.height);
      setMenu(menuShown(-bounds.top, canvas.clientWidth / 320, 'phone'));
      delete hero.dataset.pinned;
      for (const name of ['type', 'copy']) setPin(name, motion.fade, 0);
      hero.style.setProperty('--intro-lift', `${motion.lift}vw`);
      hero.style.setProperty('--intro-leave', String(1 - motion.fade));
      return;
    }
    const unit = canvas.clientWidth / 1024;
    const motion = introMotion(scrolled, unit);
    setMenu(menuShown(-bounds.top, unit, reduce.matches ? 'loose' : 'held'));
    if (reduce.matches) delete hero.dataset.pinned;
    else hero.dataset.pinned = '';
    setPin('type', 1 - motion.type, motion.holds.type);
    setPin('copy', 1 - motion.copy, motion.holds.copy);
    hero.style.setProperty('--intro-lift', '0px');
    hero.style.setProperty('--intro-leave', String(motion.worn));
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
