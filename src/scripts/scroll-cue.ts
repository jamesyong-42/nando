import { Jelly, wake } from './jelly';
import { media, REDUCED_MOTION } from './lib/preferences';
import { CUE, CUE_PASS, cueDeclined, cuePass, cueTurn, roomBelow } from './lib/scroll-cue';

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
 * letters move by themselves, as a link's do under the pointer (jelly.ts). The footer counts as a page's end: the
 * cue lies where the footer's links come to rest.
 */
export function setupScrollCue() {
  const cue = document.querySelector<HTMLElement>('[data-scroll-cue]');
  if (!cue || declined()) return;
  const root = document.documentElement;
  const runway = document.querySelector<HTMLElement>('.wash-runway');
  // A page without a footer has nothing at its end to say that it goes on: there the
  // room the wash comes up in counts as somewhere to scroll to.
  const footed = document.querySelector('.page-footer') !== null;
  let timer = 0;

  // Something passes through the word every little while, as a pointer would, and its
  // letters answer as a link's do.
  const word = cue.querySelector<HTMLElement>('.scroll-cue-word') ?? cue;
  const jelly = new Jelly(word);
  const still = media(REDUCED_MOTION);
  let passes = 0;
  let passed = Infinity;
  jelly.lead = (seconds) => {
    passed += seconds;
    const box = word.getBoundingClientRect();
    const at = cuePass(passed, box.width, Number.parseFloat(getComputedStyle(word).fontSize));
    jelly.aim = at && {
      x: box.left + box.width / 2 + at.x,
      y: box.top + box.height / 2 + at.y,
    };
  };
  const pass = () => {
    if (still.matches || !cue.hasAttribute('data-show')) return;
    passed = 0;
    wake(jelly);
  };

  const blocked = () =>
    document.hidden ||
    'wash' in root.dataset ||
    'gate' in root.dataset ||
    document.querySelector('dialog[open]') !== null;
  const wait = (time: number) => {
    clearTimeout(timer);
    timer = window.setTimeout(look, time);
  };
  function look() {
    const room = roomBelow(
      scrollY,
      innerHeight,
      root.scrollHeight,
      footed ? runway?.offsetHeight : 0,
    );
    const turn = cueTurn(room, blocked());
    if (turn === 'show' && cue && !cue.hasAttribute('data-show')) {
      cue.setAttribute('data-show', '');
      clearInterval(passes);
      passes = window.setInterval(pass, CUE_PASS.every);
      // The first, once the word has come in.
      window.setTimeout(pass, CUE_PASS.every / 3);
    } else if (turn === 'wait') wait(CUE.looks);
  }
  const hide = () => {
    if (cue.hasAttribute('data-show')) {
      cue.removeAttribute('data-show');
      clearInterval(passes);
    }
    wait(CUE.rests);
  };

  window.addEventListener('scroll', hide, { passive: true });
  window.addEventListener('resize', hide);
  document.addEventListener('visibilitychange', hide);
  wait(CUE.opens);
}
