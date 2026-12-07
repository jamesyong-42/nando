/** How long a page stays covered if the scene never takes over, in milliseconds. */
const LONGEST_COVER = 4000;
/** How long the cover takes to slide away (the `wash-away` animation in wash.css). */
const SLIDE = 700;

/**
 * A page reached through the wash (src/webgl/scenes/wash) opens covered: the script in
 * Site.astro's head sets `data-wash="in"` on the document. The wash scene takes the
 * cover over and moves it on. If the scene cannot run here, or takes too long, the
 * cover slides away by itself, as the original site's did.
 */
export function setupWashArrival() {
  const root = document.documentElement;
  if (root.dataset.wash !== 'in') return;
  const host = document.querySelector<HTMLElement>('[data-webgl-scene="wash"]');
  const slideAway = () => {
    if (root.dataset.wash !== 'in') return;
    root.dataset.wash = 'out';
    setTimeout(() => delete root.dataset.wash, SLIDE);
  };
  const check = () => {
    const state = host?.dataset.webglState;
    // Off, failed, or running with the wash turned off (`?wash=none`).
    if (!host || state === 'off' || state === 'failed' || 'washDeclined' in host.dataset) {
      slideAway();
    }
  };
  if (host) {
    new MutationObserver(check).observe(host, {
      attributes: true,
      attributeFilter: ['data-webgl-state', 'data-wash-declined'],
    });
  }
  check();
  setTimeout(slideAway, LONGEST_COVER);
}
