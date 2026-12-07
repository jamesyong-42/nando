/**
 * The page's text selection, as lettering drawn on a canvas needs it: which of its
 * letters are selected, and what selected text looks like on this page.
 */
import type { Source } from './read';

/** Selected text as CSS has it: a ghost of the letters, in this colour and opacity. */
export interface GhostStyle {
  colour: string;
  opacity: number;
}

/**
 * What selected text looks like for `style`'s element: `--ghost` and `--ghost-opacity`
 * (base.css). Undefined where a selection is marked the plain way, as it is when more
 * contrast is asked for: there a canvas leaves the marking to the page.
 */
export function ghostOf(style: CSSStyleDeclaration): GhostStyle | undefined {
  const colour = style.getPropertyValue('--ghost').trim();
  const opacity = Number.parseFloat(style.getPropertyValue('--ghost-opacity'));
  return colour && opacity > 0 ? { colour, opacity } : undefined;
}

/**
 * Which of the characters at `sources` are selected: 1 for each that is, 0 otherwise.
 *
 * @param sources The characters, in the order of the page's text.
 */
export function chosenLetters(sources: readonly Source[], selection: Selection | null): Uint8Array {
  const chosen = new Uint8Array(sources.length);
  if (!selection || selection.isCollapsed) return chosen;
  for (let index = 0; index < selection.rangeCount; index++) {
    const range = selection.getRangeAt(index);
    let node: Text | undefined;
    /** Whether the range takes in none of the node's text, or all of it. */
    let none = true;
    let whole = false;
    for (const [letter, source] of sources.entries()) {
      if (source.node !== node) {
        node = source.node;
        // Text the page has since replaced, or that cannot be selected, is not.
        none =
          !node.isConnected ||
          !range.intersectsNode(node) ||
          (node.parentElement !== null &&
            getComputedStyle(node.parentElement).userSelect === 'none');
        whole = !none && range.isPointInRange(node, 0) && range.isPointInRange(node, node.length);
      }
      if (none) continue;
      if (
        whole ||
        (range.isPointInRange(node, source.start) && range.isPointInRange(node, source.end))
      ) {
        chosen[letter] = 1;
      }
    }
  }
  return chosen;
}
