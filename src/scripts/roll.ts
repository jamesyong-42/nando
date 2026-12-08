import { waveStep, wordsOf } from './lib/letters';
import { media } from './lib/preferences';

/** Where letters may move: a mouse over them, motion allowed, colours the page's own. */
const CAN =
  '(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference) and (forced-colors: none)';

/** What Chromium lays boxes out in: a 64th of a CSS pixel. */
const UNIT = 1 / 64;
const onUnits = (length: number) => Math.round(length / UNIT) * UNIT;

const element = (tag: string, name: string) => {
  const made = document.createElement(tag);
  made.className = name;
  return made;
};

/**
 * Sets one text node letter by letter: words that do not break, of letters that can each
 * move. Every letter is given the room it had in the text, kerning and letter spacing
 * included, so that the lettering stays exactly where it was. False, with nothing
 * changed, if the text cannot be measured (it is not laid out).
 *
 * The letters are for the eye only. A browser names a link by its letters one at a time
 * once each is a box of its own ("M o r e"), so the text itself is kept beside them,
 * unseen, for whatever reads the page aloud.
 */
function setInLetters(text: Text): boolean {
  const parent = text.parentElement;
  const source = text.data;
  const words = wordsOf(source);
  if (!parent || words.length === 0) return false;
  const size = Number.parseFloat(getComputedStyle(parent).fontSize);
  const range = document.createRange();
  const line = element('span', 'roll-line');
  line.setAttribute('aria-hidden', 'true');
  /** Each word's box, and where the word began and ended in the text. */
  const placed: { holder: HTMLElement; left: number; right: number }[] = [];
  if (/^\s/.test(source)) line.append(' ');
  for (const [index, word] of words.entries()) {
    if (index > 0) line.append(' ');
    const holder = element('span', 'roll-word');
    // Where each letter starts, and where the last ends. A letter's own box is no
    // measure of its room: the browser reports it a shade wide.
    const edges: number[] = [];
    for (const offset of word.offsets) {
      if (offset >= source.length) break;
      range.setStart(text, offset);
      range.setEnd(text, offset + 1);
      const box = range.getBoundingClientRect();
      // White space that takes no room (a line's end) says nothing about the last letter.
      if (edges.length === word.letters.length && !(box.width > 0)) break;
      edges.push(box.left);
    }
    if (edges.length === word.letters.length) {
      range.setStart(text, word.offsets.at(-2) ?? 0);
      range.setEnd(text, word.offsets.at(-1) ?? 0);
      edges.push(range.getBoundingClientRect().right);
    }
    const start = edges[0] ?? 0;
    placed.push({ holder, left: start, right: edges.at(-1) ?? start });
    for (const [at, letter] of word.letters.entries()) {
      // A box is laid out in whole layout units. Each letter's edges are put on the
      // nearest ones, counted from the start of its word: rounding every width by itself
      // would let the last letters of a long word drift.
      const width = onUnits((edges[at + 1] ?? 0) - start) - onUnits((edges[at] ?? 0) - start);
      if (!(width > 0) || !(size > 0)) return false;
      const glyph = element('span', 'roll-letter');
      glyph.style.width = `${(width + UNIT / 4) / size}em`;
      glyph.textContent = letter;
      holder.append(glyph);
    }
    line.append(holder);
  }
  if (/\s$/.test(source)) line.append(' ');
  const said = element('span', 'sr-only');
  said.textContent = source;
  const roll = element('span', 'roll');
  roll.append(line, said);
  text.replaceWith(roll);
  // The space between two words is not quite what it was between two letters of one
  // text (kerning, and rounding). Each word on a line is put back where the text had it.
  let before: (typeof placed)[number] | undefined;
  for (const word of placed) {
    const box = word.holder.getBoundingClientRect();
    const last = before?.holder.getBoundingClientRect();
    if (before && last && Math.abs(last.top - box.top) < 1 && word.left > before.right) {
      const off = word.left - before.right - (box.left - last.right);
      word.holder.style.marginLeft = `${onUnits(off) / size}em`;
    }
    before = word;
  }
  return true;
}

/** The text nodes of a host that are still to be set in letters. */
function plainTexts(host: HTMLElement): Text[] {
  const holders = [host, ...host.querySelectorAll<HTMLElement>('[data-roll-text]')];
  return holders.flatMap((holder) =>
    [...holder.childNodes].filter(
      (node): node is Text => node instanceof Text && node.data.trim() !== '',
    ),
  );
}

/**
 * Sets a host's lettering in letters, and numbers them for the wave that runs through
 * them. True if anything was set that was not before: its letters have then to be laid
 * out once before they move.
 */
function prepare(host: HTMLElement): boolean {
  const texts = plainTexts(host);
  if (texts.length === 0) return false;
  let changed = false;
  for (const text of texts) if (setInLetters(text)) changed = true;
  if (!changed) return false;
  const letters = host.querySelectorAll<HTMLElement>('.roll-letter');
  for (const [index, letter] of letters.entries()) letter.style.setProperty('--i', String(index));
  host.style.setProperty('--roll-step', `${waveStep(letters.length)}ms`);
  host.dataset.rollReady = '';
  return true;
}

/**
 * The lettering of links and buttons marked `data-roll` rolls over, letter after letter,
 * while the pointer or the keyboard is on them (controls.css). The text is taken apart
 * only then, and only where letters may move; everywhere else it is left as it is, and
 * the plain underline of a link stays.
 *
 * What rolls is the text directly inside the host, or inside anything in it marked
 * `data-roll-text`. A link to the page that is open does not roll.
 */
export function setupRoll() {
  const can = media(CAN);
  const hostOf = (target: EventTarget | null) =>
    target instanceof Element
      ? target.closest<HTMLElement>('[data-roll]:not([aria-current])')
      : null;
  const enter = (host: HTMLElement) => {
    if (!can.matches || 'hot' in host.dataset) return;
    // New letters are laid out where they rest before they are told to move.
    if (prepare(host)) host.getBoundingClientRect();
    host.dataset.hot = '';
  };
  const leave = (host: HTMLElement) => {
    if (host.matches(':hover') && can.matches) return;
    if (host.matches(':focus-visible')) return;
    delete host.dataset.hot;
  };
  document.addEventListener('pointerover', (event) => {
    const host = hostOf(event.target);
    if (host && event.pointerType === 'mouse') enter(host);
  });
  document.addEventListener('pointerout', (event) => {
    const host = hostOf(event.target);
    if (host && !(event.relatedTarget instanceof Node && host.contains(event.relatedTarget))) {
      // Asked once the pointer is really off it.
      requestAnimationFrame(() => leave(host));
    }
  });
  document.addEventListener('focusin', (event) => {
    const host = hostOf(event.target);
    if (host?.matches(':focus-visible')) enter(host);
  });
  document.addEventListener('focusout', (event) => {
    const host = hostOf(event.target);
    if (host) requestAnimationFrame(() => leave(host));
  });
}
