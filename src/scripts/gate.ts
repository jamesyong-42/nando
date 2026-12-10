import { PageHold } from '../webgl/scenes/wash/hold';
import { advance, GATE, GATE_OPENS } from './lib/gate';
import { pageLoading, SHARE } from './lib/loading';
import { media, REDUCED_MOTION } from './lib/preferences';

/** Whether the page was left at its top: a reload there opens with the gate again. */
const LEFT_AT_TOP = 'gate-top';

/** Resolves once a picture is there, or will not come. */
function pictureArrives(picture: HTMLImageElement): Promise<void> {
  if (picture.complete) return Promise.resolve();
  return new Promise((resolve) => {
    picture.addEventListener('load', () => resolve(), { once: true });
    picture.addEventListener('error', () => resolve(), { once: true });
  });
}

/**
 * The gate of the opening page (the bar and the rules that show it: gate.css; whether a
 * page opens with it: the script in Site.astro's head, before the first paint). Until
 * the spread and the window below it have what they need, the page shows a bar that
 * fills along the top, and its signature where it belongs, drawn in line as far as the
 * bar has got (`--gate-shown`). Then it opens in one motion: the full bar drops to the
 * first rule while the signature is inked, and as the bar lands the strings are struck
 * and the lettering arrives. From then on the page scrolls.
 */
export function setupGate() {
  const root = document.documentElement;
  window.addEventListener('pagehide', () => {
    try {
      sessionStorage.setItem(LEFT_AT_TOP, window.scrollY > 1 ? '0' : '1');
    } catch {
      // No storage: a reload opens as a first visit does.
    }
  });
  const bar = document.querySelector<HTMLElement>('.gate-bar');
  if (root.dataset.gate !== 'loading' || !bar) return;
  // From here on the gate is this script's to open (see the head script's last resort).
  bar.setAttribute('aria-valuenow', '0');
  const hold = new PageHold();
  hold.hold(0);
  for (const [name, seconds] of [
    ['falls', GATE.falls],
    ['fades', GATE.fades],
  ] as const) {
    root.style.setProperty(`--gate-${name}`, `${seconds}s`);
  }

  /** Lets the page go, whoever opened it. */
  const finish = () => {
    hold.release();
    // The signature has been drawn: without the gate's word its own entrance would
    // start now, and draw it again (intro.css).
    document.querySelector<SVGElement>('.signature')?.style.setProperty('animation', 'none');
    delete root.dataset.gate;
    for (const name of ['shown', 'falls', 'fades', 'rule-top', 'rule-height']) {
      root.style.removeProperty(`--gate-${name}`);
    }
  };

  // The steps that follow are timed by the frames, as the bar is: a page busy drawing its
  // arrival may keep a timer waiting for seconds.
  const open = () => {
    const still = media(REDUCED_MOTION).matches;
    // The bar drops to where the spread's first rule lies, and becomes as fine.
    const rule = [...document.querySelectorAll<HTMLElement>('.intro-rules i')]
      .map((line) => line.getBoundingClientRect())
      .find((box) => box.width > 0);
    if (rule) {
      root.style.setProperty('--gate-rule-top', `${rule.top}px`);
      root.style.setProperty('--gate-rule-height', `${rule.height}px`);
    }
    const falls = still || !rule ? 0 : GATE.falls;
    const over = falls + GATE.fades;
    const from = performance.now();
    root.dataset.gate = 'falling';
    const step = (time: number) => {
      const since = (time - from) / 1000;
      if (root.dataset.gate === 'falling' && since >= falls) {
        root.dataset.gate = 'open';
        hold.release();
        document.dispatchEvent(new Event(GATE_OPENS));
      }
      if (since >= over) finish();
      else requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  };

  const begin = () => {
    void document.fonts.ready.then(pageLoading.wait(SHARE.font));
    // The pictures of the first windows; what lies further down loads as it comes near.
    const near = window.innerHeight * GATE.near;
    for (const picture of document.images) {
      const box = picture.getBoundingClientRect();
      if (box.width === 0 || box.top > near) continue;
      picture.loading = 'eager';
      pageLoading.until(SHARE.picture, pictureArrives(picture));
    }
    let shown = 0;
    let waited = 0;
    let last = performance.now();
    const frame = (time: number) => {
      // Opened by the last resort in the head script: nothing is left to do but let go.
      if (root.dataset.gate !== 'loading') {
        finish();
        return;
      }
      const seconds = Math.min(0.1, (time - last) / 1000);
      last = time;
      waited += seconds;
      shown = advance(shown, waited > GATE.longest ? 1 : pageLoading.arrived, seconds);
      root.style.setProperty('--gate-shown', shown.toFixed(4));
      bar.setAttribute('aria-valuenow', String(Math.round(shown * 100)));
      if (shown < 1) requestAnimationFrame(frame);
      else open();
    };
    requestAnimationFrame(frame);
  };
  // Once every script of the page has said what it waits for.
  if (document.readyState === 'complete') begin();
  else document.addEventListener('DOMContentLoaded', begin, { once: true });
}
