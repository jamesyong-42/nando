/** The phone breakpoint, shared with every `@media (max-width: 700px)` block in CSS. */
export const PHONE = '(max-width: 700px)';

/**
 * The page holds still: nothing moves by itself or with the scroll, no scene runs, and
 * every video waits to be started. Asked for with `?motion=off` (kept for the visit),
 * and by the tests that need a page at rest. The script in Site.astro's head says it on
 * the root before the first paint (`data-calm`), and the styles hang on that mark.
 *
 * It is not the system's wish for less motion, which the site does not ask about: the
 * owner's decision of December 2026, after phones that had it set showed his site
 * standing still. A unit test holds that nothing here names it (tests/unit/motion.test.ts).
 */
export function calm(): boolean {
  return 'calm' in document.documentElement.dataset;
}

/**
 * The page is shown at rest, as its HTML and CSS alone: no script of the site runs, no
 * scene, no motion. The local editor asks for it (`data-still` on the root, set in the
 * head before any script; see editor/ and the README, "The editor"), so that what it
 * measures and moves is the page itself.
 */
export function still(): boolean {
  return 'still' in document.documentElement.dataset;
}

const lists = new Map<string, MediaQueryList>();

/** A cached MediaQueryList, so every module observes the same instance. */
export function media(query: string): MediaQueryList {
  let list = lists.get(query);
  if (!list) {
    list = matchMedia(query);
    lists.set(query, list);
  }
  return list;
}

interface NetworkInformation {
  saveData?: boolean;
}

/** Whether the visitor has asked the browser to reduce data usage. */
export function prefersSaveData(): boolean {
  return (
    (navigator as Navigator & { connection?: NetworkInformation }).connection?.saveData === true
  );
}
