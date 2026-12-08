import { Drag, DRAG_REACH } from '../webgl/scenes/media-cards/drag';
import { atRest, BOLD, DRAG_SIDE, letterPose, REACH, type Point } from './lib/jelly';
import { wordsOf } from './lib/letters';
import { media } from './lib/preferences';
import { Spring } from './lib/spring';

/** Where letters may move: a mouse over them, motion allowed, colours the page's own. */
const CAN =
  '(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference) and (forced-colors: none)';

/** How quickly the lens follows the pointer, and comes and goes: the text scene's own. */
const LENS_FOLLOW = 16;
const LENS_FADE = 10;
/** The lens swings a little past its strength as it comes and goes: 1 would not. */
const LENS_SWING = 0.55;
/** A press turns the lens inside out: the letters under it shrink, and spring back. */
const PRESSED = -0.7;
/** A button that is jelly itself: how it swells under the pointer and gives when pressed… */
const BODY = { hot: 1.04, pressed: 0.93, frequency: 15, swing: 0.3 } as const;
/** …how far it goes with the pull on its letters, and how much its wobble flattens it. */
const BODY_FOLLOWS = 0.7;
const BODY_SQUASH = 0.012;
/** The longest step between two frames that is taken at face value, in seconds. */
const LONGEST_STEP = 1 / 30;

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
  const line = element('span', 'jelly-line');
  line.setAttribute('aria-hidden', 'true');
  /** Each word's box, and where the word began and ended in the text. */
  const placed: { holder: HTMLElement; left: number; right: number }[] = [];
  if (/^\s/.test(source)) line.append(' ');
  for (const [index, word] of words.entries()) {
    if (index > 0) line.append(' ');
    const holder = element('span', 'jelly-word');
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
      const glyph = element('span', 'jelly-letter');
      glyph.style.width = `${(width + UNIT / 4) / size}em`;
      glyph.textContent = letter;
      holder.append(glyph);
    }
    line.append(holder);
  }
  if (/\s$/.test(source)) line.append(' ');
  const said = element('span', 'sr-only');
  said.textContent = source;
  const whole = element('span', 'jelly');
  whole.append(line, said);
  text.replaceWith(whole);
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
  const holders = [host, ...host.querySelectorAll<HTMLElement>('[data-jelly-text]')];
  return holders.flatMap((holder) =>
    [...holder.childNodes].filter(
      (node): node is Text => node instanceof Text && node.data.trim() !== '',
    ),
  );
}

/**
 * Sets a host's lettering in letters. True if anything was set that was not before.
 */
function prepare(host: HTMLElement): boolean {
  let changed = false;
  for (const text of plainTexts(host)) if (setInLetters(text)) changed = true;
  if (changed) host.dataset.jellyReady = '';
  return changed;
}

/**
 * Lettering that answers the pointer as the scenes' lettering does (lib/jelly.ts): the
 * letters of one host, and what moves them.
 */
export class Jelly {
  /** Where the pointer is, in the window; undefined once it has left. */
  aim: Point | undefined;
  /** Aim at the host's middle instead: the keyboard is on it. */
  centred = false;
  pressed = false;
  /** Called before every step, for whoever leads the pointer by hand. */
  lead: ((seconds: number) => void) | undefined;

  /** Each letter, and where its middle rests from the host's middle. */
  private letters: { element: HTMLElement; x: number; y: number; moved: boolean }[] = [];
  private size = 16;
  private readonly lensX = new Spring(LENS_FOLLOW, 1);
  private readonly lensY = new Spring(LENS_FOLLOW, 1);
  private readonly strength = new Spring(LENS_FADE, LENS_SWING);
  private readonly drag = new Drag();
  private readonly swell = new Spring(BODY.frequency, BODY.swing, 1);
  private placed = false;
  private last: Point | undefined;
  private shift: Point = { x: 0, y: 0 };

  /**
   * @param body The host is a button that swells, gives and follows as a whole.
   */
  constructor(
    readonly host: HTMLElement,
    private readonly body = false,
  ) {}

  /** Reads where the letters rest. Only while nothing has moved them. */
  measure() {
    const box = this.host.getBoundingClientRect();
    const middle = { x: box.left + box.width / 2, y: box.top + box.height / 2 };
    this.size = Number.parseFloat(getComputedStyle(this.host).fontSize) || 16;
    this.letters = [...this.host.querySelectorAll<HTMLElement>('.jelly-letter')].map((element) => {
      const own = element.getBoundingClientRect();
      return {
        element,
        x: own.left + own.width / 2 - middle.x,
        y: own.top + own.height / 2 - middle.y,
        moved: false,
      };
    });
  }

  /** Moves on by `seconds`. False once everything has come to rest. */
  step(seconds: number): boolean {
    this.lead?.(seconds);
    // The host's own middle, wherever the page has scrolled it and its own swing put it.
    const box = this.host.getBoundingClientRect();
    const middle = {
      x: box.left + box.width / 2 - this.shift.x,
      y: box.top + box.height / 2 - this.shift.y,
    };
    const at = this.centred
      ? { x: 0, y: 0 }
      : this.aim && { x: this.aim.x - middle.x, y: this.aim.y - middle.y };

    if (at && !this.placed) {
      this.lensX.value = at.x;
      this.lensY.value = at.y;
      this.lensX.velocity = this.lensY.velocity = 0;
      this.placed = true;
    }
    if (at) {
      this.lensX.step(at.x, seconds);
      this.lensY.step(at.y, seconds);
    }
    const wanted = at ? (this.pressed ? PRESSED : 1) : 0;
    this.strength.step(wanted, seconds);
    const settled = this.strength.settle(wanted, 0.004, 0.02);
    if (!at && settled) this.placed = false;

    const side = this.size * DRAG_SIDE;
    const speedX = this.aim && this.last ? (this.aim.x - this.last.x) / seconds : 0;
    const speedY = this.aim && this.last ? (this.aim.y - this.last.y) / seconds : 0;
    this.drag.step(this.centred ? undefined : at, speedX, speedY, side, seconds);
    this.last = this.aim && { ...this.aim };

    const lens = {
      x: this.lensX.value,
      y: this.lensY.value,
      reach: this.size * REACH,
      strength: this.strength.value,
    };
    const grip = {
      x: this.drag.x,
      y: this.drag.y,
      pullX: this.drag.pullX,
      pullY: this.drag.pullY,
      hold: side * DRAG_REACH,
    };
    for (const letter of this.letters) {
      const pose = letterPose(letter, lens, grip);
      if (atRest(pose)) {
        if (letter.moved) this.release(letter);
        continue;
      }
      const { a, b, c, d, x, y } = pose;
      letter.element.style.transform = `matrix(${a}, ${b}, ${c}, ${d}, ${x}, ${y})`;
      letter.element.style.setProperty(
        '-webkit-text-stroke-width',
        `${pose.weight * 2 * BOLD * this.size}px`,
      );
      letter.moved = true;
    }

    let swelling = false;
    if (this.body) {
      const full = at ? (this.pressed ? BODY.pressed : BODY.hot) : 1;
      this.swell.step(full, seconds);
      swelling = !this.swell.settle(full, 0.0005, 0.005);
      // Flattened one way and drawn out the other by as much as it is moving.
      const squash = Math.max(-0.08, Math.min(0.08, this.swell.velocity * BODY_SQUASH));
      this.shift = { x: grip.pullX * BODY_FOLLOWS, y: grip.pullY * BODY_FOLLOWS };
      const idle = !swelling && this.swell.value === 1 && this.drag.resting;
      this.host.style.scale = idle
        ? ''
        : `${this.swell.value + squash} ${this.swell.value - squash}`;
      this.host.style.translate = idle ? '' : `${this.shift.x}px ${this.shift.y}px`;
      if (idle) this.shift = { x: 0, y: 0 };
    }

    return Boolean(at) || !settled || !this.drag.resting || swelling;
  }

  /** Puts every letter back and reads them again: the host's text has been set anew. */
  reset() {
    for (const letter of this.letters) this.release(letter);
    this.measure();
  }

  private release(letter: { element: HTMLElement; moved: boolean }) {
    letter.element.style.removeProperty('transform');
    letter.element.style.removeProperty('-webkit-text-stroke-width');
    letter.moved = false;
  }
}

const awake = new Set<Jelly>();
let frame = 0;
let before = 0;

function tick(now: number) {
  const seconds = Math.min(LONGEST_STEP, Math.max(0.001, (now - before) / 1000));
  before = now;
  for (const jelly of awake) if (!jelly.step(seconds)) awake.delete(jelly);
  frame = awake.size > 0 ? requestAnimationFrame(tick) : 0;
}

/** Sets a jelly going, if it is not: its letters are read where they rest first. */
export function wake(jelly: Jelly) {
  if (awake.has(jelly)) return;
  jelly.measure();
  awake.add(jelly);
  if (!frame) {
    before = performance.now();
    frame = requestAnimationFrame(tick);
  }
}

/**
 * The lettering of links and buttons marked `data-jelly` answers the pointer and the
 * keyboard as the lettering the scenes draw does: under the pointer the letters grow and
 * put on weight and their neighbours move aside, and they are pulled along with it and
 * swing back like jelly. A press pushes them in. The text is taken apart only when it
 * is first needed, and only where letters may move; everywhere else it is left as it
 * is, and the plain underline of a link stays.
 *
 * What moves is the text directly inside the host, or inside anything in it marked
 * `data-jelly-text`; anything in it with the class `jelly-letter` already moves as one
 * letter. `data-jelly="body"` is a button that swells and gives as a whole. A link to
 * the page that is open is left alone.
 */
export function setupJelly() {
  const can = media(CAN);
  const jellies = new WeakMap<HTMLElement, Jelly>();
  const hostOf = (target: EventTarget | null) =>
    target instanceof Element
      ? target.closest<HTMLElement>('[data-jelly]:not([aria-current])')
      : null;
  const jellyOf = (host: HTMLElement) => {
    let jelly = jellies.get(host);
    if (!jelly) {
      jelly = new Jelly(host, host.dataset.jelly === 'body');
      jellies.set(host, jelly);
    }
    return jelly;
  };
  /** Starts a host's letters, read anew if its text has been set since. */
  const start = (host: HTMLElement, change: (jelly: Jelly) => void) => {
    if (!can.matches) return;
    const jelly = jellyOf(host);
    if (prepare(host)) jelly.reset();
    change(jelly);
    host.dataset.hot = '';
    wake(jelly);
  };
  const cool = (host: HTMLElement) => {
    const jelly = jellies.get(host);
    if (!jelly?.aim && !jelly?.centred) delete host.dataset.hot;
  };

  document.addEventListener('pointerover', (event) => {
    const host = hostOf(event.target);
    if (host && event.pointerType === 'mouse') {
      start(host, (jelly) => (jelly.aim = { x: event.clientX, y: event.clientY }));
    }
  });
  document.addEventListener(
    'pointermove',
    (event) => {
      const jelly = jellies.get(hostOf(event.target) ?? document.body);
      if (jelly?.aim) jelly.aim = { x: event.clientX, y: event.clientY };
    },
    { passive: true },
  );
  document.addEventListener('pointerout', (event) => {
    const host = hostOf(event.target);
    const jelly = host && jellies.get(host);
    if (!host || !jelly) return;
    if (event.relatedTarget instanceof Node && host.contains(event.relatedTarget)) return;
    jelly.aim = undefined;
    jelly.pressed = false;
    cool(host);
  });
  document.addEventListener('pointerdown', (event) => {
    const jelly = jellies.get(hostOf(event.target) ?? document.body);
    if (jelly?.aim) jelly.pressed = true;
  });
  for (const type of ['pointerup', 'pointercancel', 'dragend']) {
    document.addEventListener(type, () => {
      for (const jelly of awake) jelly.pressed = false;
    });
  }
  document.addEventListener('focusin', (event) => {
    const host = hostOf(event.target);
    if (host?.matches(':focus-visible')) start(host, (jelly) => (jelly.centred = true));
  });
  document.addEventListener('focusout', (event) => {
    const host = hostOf(event.target);
    const jelly = host && jellies.get(host);
    if (!host || !jelly) return;
    jelly.centred = false;
    cool(host);
  });
}
