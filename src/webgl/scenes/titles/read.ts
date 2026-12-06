import { shownCharacter, type Placement } from './layout';

/**
 * Where the page set each character of `element`, relative to `origin` (CSS pixels in
 * the viewport). The browser has already done the line breaking, kerning and letter
 * spacing; this only reads the result. Undefined if a character cannot be matched.
 *
 * @param ascender How far the font reaches above the baseline, in ems.
 */
export function readPlacements(
  element: HTMLElement,
  ascender: number,
  origin: { x: number; y: number },
): Placement[] | undefined {
  const style = getComputedStyle(element);
  const size = Number.parseFloat(style.fontSize);
  // A character's box runs from the font's ascent to its descent, and Chromium lays
  // text out with the ascent in whole pixels.
  const ascent = Math.round(ascender * size);
  const placements: Placement[] = [];
  const range = document.createRange();
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.nodeValue ?? '';
    let start = 0;
    for (const character of text) {
      const end = start + character.length;
      range.setStart(node, start);
      range.setEnd(node, end);
      start = end;
      const shown = shownCharacter(character, style.textTransform);
      const code = shown?.codePointAt(0);
      if (code === undefined) return undefined;
      // A space that a line break swallowed has no box.
      const box = range.getClientRects()[0];
      if (!box) continue;
      placements.push({
        code,
        x: box.left - origin.x,
        baseline: box.top + ascent - origin.y,
        size,
      });
    }
  }
  return placements;
}
