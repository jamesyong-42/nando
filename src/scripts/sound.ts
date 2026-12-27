import type { Instrument } from './instrument';

/** Where the choice is kept for the pages that follow in this tab. */
const KEPT = 'sound';
/** How long the button at the top of the page shows its words after a change, in ms. */
const SAID = 1800;

/** The choice made on an earlier page of this visit, if the browser keeps such things. */
function kept(): boolean {
  try {
    return sessionStorage.getItem(KEPT) === 'on';
  } catch {
    return false;
  }
}
function keep(on: boolean) {
  try {
    if (on) sessionStorage.setItem(KEPT, 'on');
    else sessionStorage.removeItem(KEPT);
  } catch {
    // Nowhere to keep it: the next page starts silent.
  }
}

/**
 * Wires every `[data-sound]` button to one shared instrument, created on first use. The
 * instrument (src/scripts/instrument.ts) is not part of what a page loads with: it is
 * fetched when the browser has a quiet moment, so that it is there by the time a button
 * is pressed. Then it is made within that press, as some browsers ask of a sound. The
 * choice holds for the visit: a page opened with the sound on goes on sounding (the
 * script in Site.astro's head says so on the document before the first paint, for the
 * buttons to show it from the start).
 */
export function setupSound() {
  const buttons = [...document.querySelectorAll<HTMLButtonElement>('[data-sound]')];
  const root = document.documentElement;
  if (typeof AudioContext === 'undefined') {
    delete root.dataset.audio;
    return;
  }
  let instrument: Instrument | undefined;
  /** What makes the instrument, once it has been fetched. */
  let make: ((heard: (playing: boolean) => void) => Instrument) | undefined;
  let fetching: Promise<void> | undefined;
  const fetched = () =>
    (fetching ??= import('./instrument').then(({ createInstrument }) => {
      make = createInstrument;
    }));
  const soon = () => void fetched().catch(() => undefined);
  if ('requestIdleCallback' in window) requestIdleCallback(soon, { timeout: 4000 });
  else setTimeout(soon, 1500);
  let active = false;
  let playing = false;
  let said = 0;

  const show = () => {
    if (active) root.dataset.audio = playing ? 'playing' : 'on';
    else delete root.dataset.audio;
    for (const button of buttons) {
      const state = button.querySelector<HTMLElement>('[data-sound-state]');
      if (!state) continue;
      // One says what a press of it does (the menu's), the other how things are.
      const turns = 'soundTurns' in state.dataset;
      if (!turns) button.ariaPressed = String(active);
      state.textContent = active !== turns ? 'On' : 'Off';
    }
  };
  const set = (on: boolean) => {
    active = on;
    keep(on);
    instrument ??= make?.((now) => {
      if (playing === now) return;
      playing = now;
      show();
    });
    // Pressed before it was there: it follows, and says what the button says by then.
    if (instrument) instrument(on);
    else
      void fetched().then(
        () => set(active),
        () => undefined,
      );
    show();
  };
  /** The buttons say what has changed: the new word comes up, and stays for a moment. */
  const say = () => {
    clearTimeout(said);
    for (const button of buttons) {
      const state = button.querySelector<HTMLElement>('[data-sound-state]');
      if (state) {
        delete state.dataset.changed;
        // Laid out without it, for the animation to start over.
        state.getBoundingClientRect();
        state.dataset.changed = '';
      }
      button.dataset.said = '';
    }
    said = window.setTimeout(() => {
      for (const button of buttons) delete button.dataset.said;
    }, SAID);
  };

  for (const button of buttons) {
    button.hidden = false;
    button.addEventListener('click', () => {
      set(!active);
      say();
    });
  }
  if (kept()) set(true);
}
