import { setupCardTilt } from './card-tilt';
import { media, still } from './lib/preferences';

// Entry point for the home gallery (src/components/Home.astro).

/** On a phone a card is in the middle of the window this close to it, in its own heights. */
const CENTRED = 0.32;

/**
 * A featured card's title comes up in giant type across the window: while the pointer is
 * on the card, or, on a phone, while the card is in the middle of the window.
 */
function setupTitles() {
  const overlay = document.querySelector<HTMLElement>('.hover-title');
  if (!overlay) return;
  const hover = media('(hover: hover) and (pointer: fine) and (min-width: 701px)');
  const phone = media('(max-width: 700px)');
  const cards = [...document.querySelectorAll<HTMLElement>('[data-overlay]')];
  let shown: HTMLElement | undefined;
  const show = (card?: HTMLElement) => {
    if (card === shown) return;
    shown = card;
    if (card) overlay.textContent = card.dataset.overlay ?? '';
    overlay.classList.toggle('visible', card !== undefined);
  };
  const hide = () => show();
  for (const card of cards) {
    const reached = () => {
      if (hover.matches) show(card);
    };
    const left = () => {
      if (hover.matches) hide();
    };
    card.addEventListener('pointerenter', reached);
    card.addEventListener('pointerleave', left);
    card.addEventListener('focus', reached);
    card.addEventListener('blur', left);
    card.addEventListener('click', hide);
  }
  const look = () => {
    if (!phone.matches) return;
    show(
      cards.find((card) => {
        const { top, height } = card.getBoundingClientRect();
        return Math.abs(top + height / 2 - innerHeight / 2) < height * CENTRED;
      }),
    );
  };
  window.addEventListener('scroll', () => requestAnimationFrame(look), { passive: true });
  window.addEventListener('pageshow', () => {
    hide();
    look();
  });
}

/** `/home/#project-index` (the footer's "Projects" link) opens the full project list. */
function openIndexFromHash() {
  if (window.location.hash === '#project-index') {
    document.querySelector<HTMLDetailsElement>('#project-index details')?.setAttribute('open', '');
  }
}

if (!still()) {
  setupTitles();
  setupCardTilt();
}
openIndexFromHash();
window.addEventListener('hashchange', openIndexFromHash);
