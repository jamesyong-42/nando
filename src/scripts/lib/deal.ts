/**
 * The gallery is dealt anew on every visit: its *places* stay as designed (a card's
 * frame, travel and phone frame), and its projects are dealt into them, as are the
 * roundnesses of its corners. A visitor who comes back finds other projects at the top.
 *
 * `Home.astro` writes both functions into the page, as they are, in a script that runs
 * right after the cards and before anything is painted. So neither may use anything from
 * outside itself: no import, no constant of this module.
 */

/** The parameters of one deal: for each place, whose card it gets and whose corners. */
export interface Deal {
  cards: number[];
  corners: number[];
}

/** Deals `count` cards and as many corners. The same seed (a whole number) gives the same deal. */
export function deal(count: number, seed: number): Deal {
  let state = seed;
  const shuffled = () => {
    const order = Array.from({ length: count }, (_, at) => at);
    // One of those not yet drawn is taken out and put at the end, until all were.
    for (let left = count; left > 0; left--) {
      state = (state * 16807) % 2147483647;
      order.push(...order.splice(state % left, 1));
    }
    return order;
  };
  return { cards: shuffled(), corners: shuffled() };
}

/**
 * Deals the cards that stand before the script this runs in, and puts them in the order
 * they are seen in from the top, for the keyboard and for screen readers.
 *
 * The deal is kept for the visit (`sessionStorage`), so Back finds the gallery as it was
 * left. `?deal=<number>` asks for a certain one, `?deal=off` for the file's order; that
 * order also stands at rest in the editor, and where there is no storage to keep a deal.
 */
export function dealCards(dealt: typeof deal) {
  if ('still' in document.documentElement.dataset) return;
  let seed = 0;
  try {
    const kept =
      new URLSearchParams(location.search).get('deal') ??
      sessionStorage.getItem('deal') ??
      String(Math.ceil(Math.random() * 1e9));
    sessionStorage.setItem('deal', kept);
    seed = parseInt(kept);
  } catch {
    // No storage: the file's order.
  }
  // Nothing, or no number (`off`).
  if (!seed) return;
  const cards = [...document.querySelectorAll<HTMLElement>('.project-card')];
  // A card that phones do not show keeps its place: its place is not on their canvas,
  // and a project dealt there would be missing on them.
  const inDeal = cards.filter((card) => !card.classList.contains('desktop-only'));
  const places = inDeal.map((card) => ({
    style: card.style.cssText,
    corners: card.style.getPropertyValue('--corner'),
    motion: card.dataset.motion,
  }));
  const { cards: order, corners } = dealt(places.length, seed);
  places.forEach(({ style, motion }, at) => {
    const card = inDeal[order[at] ?? at];
    if (!card) return;
    card.style.cssText = style;
    card.style.setProperty('--corner', places[corners[at] ?? at]?.corners ?? '');
    card.dataset.motion = motion ?? '';
  });
  const top = matchMedia('(max-width: 700px)').matches ? '--phone-y' : '--y';
  const height = (card: HTMLElement) => parseFloat(card.style.getPropertyValue(top));
  document.currentScript?.before(...cards.sort((a, b) => height(a) - height(b)));
}
