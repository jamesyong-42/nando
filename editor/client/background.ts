/**
 * The site's background (src/lib/colours.ts), in the sidebar of every page while nothing
 * on it is selected. It is the colour of the layout in the frame, on phones the
 * desktop's until they are given their own. The page in the frame takes a colour as it is
 * chosen, and it is saved to src/data/colours.json, for the whole site. One that the text
 * could not be read on is refused, and the page keeps the one it had.
 */
import {
  ACID,
  contrast,
  INK,
  nearest,
  PAPER,
  paperProperties,
  papers,
  ratio,
  READABLE,
  refusal,
  type Colours,
} from '../../src/lib/colours.ts';
import { coloursFrom, typedColour, withOwnPhone, withPaper } from '../lib/colours.ts';
import type { Space } from '../lib/document.ts';
import { api } from './api.ts';
import { h } from './dom.ts';
import { createSaver, type Saver, type Saving } from './saver.ts';

/** Under this contrast the yellow headings are fainter than on any colour near the original. */
const FAINT = 1.15;

export interface Background extends Pick<Saver, 'settle' | 'unsaved' | 'own'> {
  readonly element: HTMLElement;
  /** Brings the field up to date with the layout in the frame. */
  show(): void;
  /** Says the background on the page in the frame: after every change, and on every page it opens. */
  apply(): void;
}

export function createBackground(options: {
  /** The page in the frame, while it is one of the site's. */
  page: () => Document | undefined;
  space: () => Space;
  status: (state: Saving) => void;
  told: (error: unknown) => void;
}): Background {
  let colours: Colours | undefined;
  /** The colour that was last refused, until another is chosen. */
  let refused: string | undefined;
  let shownFor: Space | undefined;

  const swatch = h('input', { type: 'color', ariaLabel: 'Background colour' });
  const code = h('input', { type: 'text', ariaLabel: 'Background colour, as a code' });
  code.spellcheck = false;
  const original = h('button', {
    class: 'icon',
    textContent: '↺',
    ariaLabel: 'The original background',
    on: { click: () => choose(PAPER[options.space()]) },
  });
  const reads = h('p', { class: 'hint' });
  reads.setAttribute('role', 'status');
  const closest = h('button', {
    class: 'ghost',
    on: { click: () => refused && choose(nearest(refused)) },
  });
  const own = h('input', { type: 'checkbox' });
  own.addEventListener('change', () => {
    if (!colours) return;
    refused = undefined;
    change(withOwnPhone(colours, own.checked));
  });
  const ownRow = h('label', { class: 'check' }, [
    own,
    h('span', { textContent: 'A colour of its own on phones' }),
  ]);
  const field = h('div', { class: 'colour' }, [swatch, code, original]);
  const where = h('p', { class: 'hint' });
  const element = h('section', { class: 'group background' }, [
    h('h3', { textContent: 'Background of the whole site' }),
    ownRow,
    field,
    reads,
    closest,
    where,
  ]);

  const saver = createSaver({
    name: 'colours',
    value: () => colours,
    status: options.status,
    told: options.told,
  });

  function change(next: Colours) {
    colours = next;
    show();
    apply();
    saver.save();
  }

  /** Takes a colour for the layout in the frame, unless the site could not stand on it. */
  function choose(paper: string) {
    if (!colours) return;
    const space = options.space();
    refused = refusal(paper) ? paper : undefined;
    if (refused || papers(colours)[space] === paper) show();
    else change(withPaper(colours, space, paper));
  }

  swatch.addEventListener('input', () => choose(swatch.value));
  code.addEventListener('input', () => {
    const typed = typedColour(code.value);
    if (typed) choose(typed);
  });
  code.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') code.blur();
  });
  // While a colour is being chosen its field is the person's; afterwards it says again
  // what the site has.
  swatch.addEventListener('change', () => fill(true));
  code.addEventListener('blur', () => fill(true));

  function fill(done = false) {
    if (!colours) return;
    const paper = papers(colours)[options.space()];
    if (done || document.activeElement !== swatch) swatch.value = paper;
    if (done || document.activeElement !== code) code.value = paper;
  }

  function show() {
    const space = options.space();
    // What was refused for one layout is not a word on the other.
    if (shownFor !== space) refused = undefined;
    const moved = shownFor !== space;
    shownFor = space;
    const phone = space === 'phone';
    const follows = phone && colours?.phonePaper === undefined;
    ownRow.hidden = !phone;
    own.checked = !follows;
    own.disabled = !colours;
    swatch.disabled = code.disabled = !colours || follows;
    fill(moved);
    if (!colours) return;
    const paper = papers(colours)[space];
    original.disabled = follows || paper === PAPER[space];
    original.title = `The original background, ${PAPER[space]}`;
    reads.classList.toggle('bad', refused !== undefined);
    closest.hidden = refused === undefined;
    if (refused) {
      reads.textContent = `${refusal(refused) ?? ''} The background stays ${paper}.`;
      closest.textContent = `Use the nearest that works, ${nearest(refused)}`;
    } else {
      const faint = contrast(paper, ACID) < FAINT;
      reads.textContent =
        `The blue text has a contrast of ${ratio(contrast(paper, INK))} to 1 on it; it takes at least ${READABLE}.` +
        (faint ? ' The yellow headings are fainter on it than on the original.' : '');
    }
    where.textContent = phone
      ? follows
        ? 'Phones have the desktop’s background.'
        : 'On every page, on phones only.'
      : colours.phonePaper === undefined
        ? 'On every page, phones included.'
        : 'On every page. Phones have a colour of their own: choose Phone above to change it.';
  }

  function apply() {
    const root = options.page()?.documentElement;
    if (!root || !colours) return;
    for (const [property, value] of Object.entries(paperProperties(colours))) {
      if (value === undefined) root.style.removeProperty(property);
      else root.style.setProperty(property, value);
    }
  }

  void api
    .data('colours')
    .then((stored) => {
      colours = coloursFrom(stored);
      show();
      apply();
    })
    .catch(options.told);

  return {
    element,
    show,
    apply,
    settle: saver.settle,
    get unsaved() {
      return saver.unsaved;
    },
    get own() {
      return saver.own;
    },
  };
}
