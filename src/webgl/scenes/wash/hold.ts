/**
 * Keeps the page where it is while the wash hides it. A scroll in full swing would
 * otherwise carry on down a page nobody has seen yet, and take that page's heading out
 * from under the one the wash carries.
 *
 * The wheel, a finger and the keys that scroll are stopped before they move the page.
 * Whatever else moves it (the scrollbar, a search in the page, focus, a touch scroll
 * that was already running) is put back. The listeners
 * are there only while the page is held: a wheel listener that may cancel a scroll slows
 * every scroll down.
 */

/** The keys that scroll a page (see also the script in Site.astro's head). */
const SCROLL_KEYS: ReadonlySet<string> = new Set([
  ' ',
  'PageDown',
  'PageUp',
  'ArrowDown',
  'ArrowUp',
  'Home',
  'End',
]);

/** Whether a key scrolls the page, by its `KeyboardEvent.key`. */
export const scrollsPage = (key: string) => SCROLL_KEYS.has(key);

/** Scroll positions are whole or half pixels: closer than this is the same place. */
const SAME_PLACE = 0.75;

export class PageHold {
  private held = false;
  private top = 0;

  private readonly onWheel = (event: WheelEvent) => {
    // With Control it is a pinch, which zooms.
    if (!event.ctrlKey) event.preventDefault();
  };
  private readonly onTouch = (event: TouchEvent) => {
    // Two fingers zoom. A scroll that is under way cannot be stopped: it is put back.
    if (event.touches.length === 1 && event.cancelable) event.preventDefault();
  };
  private readonly onKey = (event: KeyboardEvent) => {
    if (scrollsPage(event.key)) event.preventDefault();
  };
  private readonly onScroll = () => {
    if (Math.abs(window.scrollY - this.top) > SAME_PLACE) this.put();
  };

  /** Holds the page where it is, or scrolled to `top`: it is brought there first. */
  hold(top = window.scrollY) {
    this.top = top;
    if (Math.abs(window.scrollY - top) > SAME_PLACE) this.put();
    if (this.held) return;
    this.held = true;
    window.addEventListener('wheel', this.onWheel, { passive: false });
    window.addEventListener('touchmove', this.onTouch, { passive: false });
    window.addEventListener('keydown', this.onKey);
    window.addEventListener('scroll', this.onScroll, { passive: true });
  }

  /** Lets the page scroll again. */
  release() {
    if (!this.held) return;
    this.held = false;
    window.removeEventListener('wheel', this.onWheel);
    window.removeEventListener('touchmove', this.onTouch);
    window.removeEventListener('keydown', this.onKey);
    window.removeEventListener('scroll', this.onScroll);
  }

  private put() {
    window.scrollTo({ top: this.top, behavior: 'instant' });
  }
}
