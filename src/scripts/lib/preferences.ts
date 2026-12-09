/** The phone breakpoint, shared with every `@media (max-width: 700px)` block in CSS. */
export const PHONE = '(max-width: 700px)';
export const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';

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
