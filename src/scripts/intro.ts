import { setupGate } from './gate';
import { introMotion, menuShown, phoneIntroMotion } from './lib/intro-motion';
import { media, PHONE, REDUCED_MOTION, still } from './lib/preferences';

// Entry point for the opening spread (src/components/Intro.astro). As the visitor
// scrolls on into the gallery, the statement and then the lettering, with the signature
// that lies on it, are held where they are and fade, the lettering while the cards pass
// over it (lib/intro-motion.ts). How far each has gone (`--intro-leave`) is also what
// wears it back to lines.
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
  /**
   * How visible a held text is (1…0), how far the page scrolls with it held (px), and how
   * far it is worn (0…1).
   */
  const setPin = (name: string, fade: number, hold: number, worn: number) => {
    const pin = pins.get(name);
    pin?.style.setProperty('--intro-leave', String(worn));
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
      for (const name of ['type', 'copy']) {
        setPin(name, motion.fade, 0, 1 - motion.fade);
      }
      hero.style.setProperty('--intro-lift', `${motion.lift}vw`);
      return;
    }
    const unit = canvas.clientWidth / 1024;
    const motion = introMotion(scrolled, unit, innerHeight);
    setMenu(
      reduce.matches
        ? menuShown(-bounds.top, unit, 'loose')
        : menuShown(scrolled - motion.holds.type, unit, 'held'),
    );
    if (reduce.matches) delete hero.dataset.pinned;
    else hero.dataset.pinned = '';
    setPin('type', 1 - motion.type, motion.holds.type, motion.worn.type);
    setPin('copy', 1 - motion.copy, motion.holds.copy, motion.worn.copy);
    hero.style.setProperty('--intro-lift', '0px');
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
