import { setupCardTilt } from './card-tilt';
import { media, still } from './lib/preferences';

// Entry point for the home gallery (src/components/Home.astro).

/** Hovering a featured card shows its title in giant type across the viewport. */
function setupHoverTitles() {
  const overlay = document.querySelector<HTMLElement>('.hover-title');
  if (!overlay) return;
  const hover = media('(hover: hover) and (pointer: fine) and (min-width: 701px)');
  for (const card of document.querySelectorAll<HTMLElement>('[data-overlay]')) {
    const show = () => {
      if (!hover.matches) return;
      overlay.textContent = card.dataset.overlay || '';
      overlay.classList.add('visible');
    };
    const hide = () => overlay.classList.remove('visible');
    card.addEventListener('pointerenter', show);
    card.addEventListener('pointerleave', hide);
    card.addEventListener('focus', show);
    card.addEventListener('blur', hide);
    card.addEventListener('click', hide);
  }
  window.addEventListener('pageshow', () => overlay.classList.remove('visible'));
}

/** `/home/#project-index` (the footer's "Projects" link) opens the full project list. */
function openIndexFromHash() {
  if (window.location.hash === '#project-index') {
    document.querySelector<HTMLDetailsElement>('#project-index details')?.setAttribute('open', '');
  }
}

if (!still()) {
  setupHoverTitles();
  setupCardTilt();
}
openIndexFromHash();
window.addEventListener('hashchange', openIndexFromHash);
