import { CUE, cueDeclined, cueTurn, roomBelow } from './lib/scroll-cue';

/** How long the cue takes to go (its transition in scroll-cue.css), with a frame to spare. */
const GOES = 260;
/** Where `?cue=off` is kept for the pages that follow in this tab. */
const KEPT = 'cue';

function declined(): boolean {
  const query = new URLSearchParams(location.search).get('cue');
  try {
    if (query) sessionStorage.setItem(KEPT, query);
    return cueDeclined(query, sessionStorage.getItem(KEPT));
  } catch {
    return cueDeclined(query, null);
  }
}

/**
 * The word "Scroll" at the foot of the window (src/components/ScrollCue.astro): a
 * reminder, not a control. It shows on any page that has somewhere left to scroll to,
 * once the visitor has not scrolled for a while, and goes at the first scroll. Its
 * letters move by themselves (scroll-cue.css). The footer counts as a page's end: the
 * cue lies where the footer's links come to rest.
 */
export function setupScrollCue() {
  const cue = document.querySelector<HTMLElement>('[data-scroll-cue]');
  if (!cue || declined()) return;
  const root = document.documentElement;
  const runway = document.querySelector<HTMLElement>('.wash-runway');
  let timer = 0;
  let going = 0;

  const blocked = () =>
    document.hidden || 'wash' in root.dataset || document.querySelector('dialog[open]') !== null;
  const wait = (time: number) => {
    clearTimeout(timer);
    timer = window.setTimeout(look, time);
  };
  function look() {
    const room = roomBelow(scrollY, innerHeight, root.scrollHeight, runway?.offsetHeight);
    const turn = cueTurn(room, blocked());
    if (turn === 'show') cue?.setAttribute('data-show', '');
    else if (turn === 'wait') wait(CUE.looks);
  }
  const hide = () => {
    if (cue.hasAttribute('data-show')) {
      cue.removeAttribute('data-show');
      cue.setAttribute('data-going', '');
      clearTimeout(going);
      going = window.setTimeout(() => cue.removeAttribute('data-going'), GOES);
    }
    wait(CUE.rests);
  };

  window.addEventListener('scroll', hide, { passive: true });
  window.addEventListener('resize', hide);
  document.addEventListener('visibilitychange', hide);
  wait(CUE.opens);
}
