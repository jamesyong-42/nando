/**
 * Reads lettering from the page: where the browser put each character, and so where a
 * canvas has to draw it for the two to coincide.
 *
 * Chromium paints a box from the nearest whole device pixel (see pixels.ts) and text on
 * the nearest whole device pixel row, both counted before any `transform` or `translate`
 * that moves them; the move itself is then made in whole device pixels for a box, and
 * for text down the page. Across, text keeps its fraction of a pixel, and that of the
 * move as well.
 */
import { snapToPixels } from '../../pixels';
import { ownBox, shownCharacter, type Placement } from './layout';

/** Where a character is in the page's text: what a selection is compared with. */
export interface Source {
  node: Text;
  /** The character runs from `start` to `end` in the node's text. */
  start: number;
  end: number;
}

/** What the page set inside an element. */
export interface Reading {
  /** Each character in the element's own font, where the page paints it. */
  placements: Placement[];
  /** Where each of those characters is in the page's text. */
  sources: Source[];
  /** Elements inside it that are set in another font (emphasis in a serif), which stay HTML. */
  others: HTMLElement[];
}

interface Point {
  x: number;
  y: number;
}

/** A length of the `translate` property, which may be a share of the element's size. */
function length(value: string | undefined, whole: number): number {
  if (!value) return 0;
  const amount = Number.parseFloat(value);
  if (Number.isNaN(amount)) return 0;
  return value.endsWith('%') ? (amount / 100) * whole : amount;
}

/**
 * How far `element` is moved from where the page laid it out, by its own and its
 * ancestors' `transform` and `translate`, in CSS pixels. Undefined if one of them does
 * more than move it (turns or scales it): then a canvas cannot follow the lettering.
 */
export function shiftOf(element: Element): Point | undefined {
  const shift = { x: 0, y: 0 };
  for (let node: Element | null = element; node; node = node.parentElement) {
    const style = getComputedStyle(node);
    if (style.rotate !== 'none' || style.scale !== 'none') return undefined;
    if (style.transform !== 'none') {
      const matrix = new DOMMatrixReadOnly(style.transform);
      if (!matrix.is2D || matrix.a !== 1 || matrix.b !== 0 || matrix.c !== 0 || matrix.d !== 1) {
        return undefined;
      }
      shift.x += matrix.e;
      shift.y += matrix.f;
    }
    if (style.translate !== 'none') {
      const [x, y] = style.translate.split(' ');
      const box = node.getBoundingClientRect();
      shift.x += length(x, box.width);
      shift.y += length(y ?? '0', box.height);
    }
  }
  return shift;
}

/**
 * Where the page paints the top-left corner of `canvas`, in CSS pixels from the
 * window's. Undefined if the canvas is turned or scaled.
 *
 * @param ratio Device pixels per CSS pixel.
 */
export function paintedOrigin(canvas: Element, ratio: number): Point | undefined {
  const shift = shiftOf(canvas);
  if (!shift) return undefined;
  const box = canvas.getBoundingClientRect();
  return {
    x:
      (snapToPixels(box.left - shift.x, box.width, ratio).start + Math.round(shift.x * ratio)) /
      ratio,
    y:
      (snapToPixels(box.top - shift.y, box.height, ratio).start + Math.round(shift.y * ratio)) /
      ratio,
  };
}

/**
 * Whether text in this style is painted. A page withholds text it wants to have arrive
 * by its fill colour alone (webgl.css): it stays in place, selectable and searchable.
 */
export function isPainted(style: CSSStyleDeclaration): boolean {
  const fill = style.getPropertyValue('-webkit-text-fill-color');
  return !/^(transparent|rgba\(.*,\s*0\))$/.test(fill.trim());
}

/** Whether two computed styles set text in the same font. */
const sameFont = (a: CSSStyleDeclaration, b: CSSStyleDeclaration) =>
  a.fontFamily === b.fontFamily &&
  a.fontWeight === b.fontWeight &&
  a.fontStyle === b.fontStyle &&
  a.fontSize === b.fontSize;

/**
 * Where the page paints each character of `element`, relative to `origin` (CSS pixels
 * in the window: see `paintedOrigin`). The browser has already done the line breaking,
 * kerning and letter spacing; this only reads the result. Undefined if a character
 * cannot be matched, or the lettering is turned or scaled.
 *
 * @param ascender How far the font reaches above the baseline, in ems.
 * @param ratio Device pixels per CSS pixel.
 */
export function readPlacements(
  element: HTMLElement,
  ascender: number,
  origin: Point,
  ratio: number,
): Reading | undefined {
  const shift = shiftOf(element);
  if (!shift) return undefined;
  const moved = { x: shift.x, y: Math.round(shift.y * ratio) / ratio };
  const style = getComputedStyle(element);
  const size = Number.parseFloat(style.fontSize);
  // A character's box runs from the font's ascent to its descent, and Chromium lays
  // text out with the ascent in whole device pixels.
  const ascent = Math.round(ascender * size * ratio) / ratio;
  const placements: Placement[] = [];
  const sources: Source[] = [];
  const others = new Set<HTMLElement>();
  const own = new Map<HTMLElement, boolean>([[element, true]]);
  const range = document.createRange();
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const parent = node.parentElement;
    if (!parent || !(node instanceof Text)) continue;
    let ours = own.get(parent);
    if (ours === undefined) {
      ours = sameFont(getComputedStyle(parent), style);
      own.set(parent, ours);
    }
    if (!ours) {
      others.add(parent);
      continue;
    }
    const text = node.nodeValue ?? '';
    let start = 0;
    for (const character of text) {
      const end = start + character.length;
      const source = { node, start, end };
      range.setStart(node, start);
      range.setEnd(node, end);
      start = end;
      // A space that a line break swallowed, or text that is not shown, has no box.
      const box = ownBox(range.getClientRects());
      if (!box) continue;
      const shown = shownCharacter(character, style.textTransform);
      const code = shown?.codePointAt(0);
      if (code === undefined) return undefined;
      placements.push({
        code,
        x: box.left - shift.x + moved.x - origin.x,
        baseline: Math.round((box.top - shift.y + ascent) * ratio) / ratio + moved.y - origin.y,
        size,
      });
      sources.push(source);
    }
  }
  return { placements, sources, others: [...others] };
}
