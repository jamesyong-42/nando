import { setupCardTilt } from './card-tilt';
import { media, PHONE, REDUCED_MOTION, still } from './lib/preferences';
import { goesRound, shiftOf, takenBack, TURNS, within, type Box } from './lib/works';

// Entry point for the side works (src/pages/side-works).

/** How long the page rests before it is taken back a few turns, in milliseconds. */
const RESTED = 250;
/** The words of an open work have all arrived within this many milliseconds. */
const TOLD_WITHIN = 900;

interface Work {
  element: HTMLElement;
  picture: HTMLElement;
  open: HTMLButtonElement;
  speed: number;
  /** Its middle and its height in the column, unmoved. */
  middle: number;
  height: number;
}

/** Sets a text letter by letter, each with its turn; read out, it stays one text. */
function inLetters(element: HTMLElement, text: string): number {
  const whole = document.createElement('span');
  whole.className = 'sr-only';
  whole.textContent = text;
  const letters = document.createElement('span');
  letters.ariaHidden = 'true';
  const parts = Array.from(new Intl.Segmenter().segment(text), ({ segment }, turn) => {
    const part = document.createElement('span');
    part.className = 'work-letter';
    part.textContent = segment;
    part.style.setProperty('--n', String(turn));
    return part;
  });
  letters.append(...parts);
  element.replaceChildren(whole, letters);
  return parts.length;
}

/**
 * The side works: the column goes round as the page is scrolled, each work a little
 * faster or slower than the page, and a press on one opens it. With reduced motion the
 * page is left as its HTML has it, words and all.
 */
function setupWorks() {
  const page = document.querySelector<HTMLElement>('.works-page');
  const column = page?.querySelector<HTMLElement>('.works');
  const detail = page?.querySelector<HTMLElement>('.work-detail');
  const title = detail?.querySelector<HTMLElement>('.work-detail-title');
  const text = detail?.querySelector<HTMLElement>('.work-detail-text');
  const back = detail?.querySelector<HTMLButtonElement>('.work-back');
  if (!page || !column || !detail || !title || !text || !back) return;
  if (media(REDUCED_MOTION).matches) return;
  const root = document.documentElement;
  const phone = media(PHONE);

  const works = [...column.querySelectorAll<HTMLElement>('.work')].flatMap((element): Work[] => {
    const picture = element.querySelector<HTMLElement>('.work-picture');
    const open = element.querySelector<HTMLButtonElement>('.work-open');
    if (!picture || !open) return [];
    open.hidden = false;
    // Its controls are for when it is open: until then a press on it opens it.
    element.querySelector('.work-media')?.setAttribute('inert', '');
    const name = element.querySelector<HTMLElement>('.work-title');
    if (name) inLetters(name, name.textContent);
    const speed = Number(element.dataset.speed) || 0;
    return [{ element, picture, open, speed, middle: 0, height: 0 }];
  });
  page.dataset.opens = '';

  /** The column's own height, if it goes round. */
  let length: number | undefined;
  let current: Work | undefined;
  let raf = 0;
  let resting = 0;

  /** Reads where the works stand, with none of them moved, and whether the column goes round. */
  function measure() {
    if (!page || !column) return;
    const held = window.scrollY;
    const turn = length;
    delete page.dataset.round;
    for (const { element } of works) element.style.translate = '';
    const top = column.getBoundingClientRect().top;
    for (const work of works) {
      const box = work.element.getBoundingClientRect();
      work.height = box.height;
      work.middle = box.top - top + box.height / 2;
    }
    // (A work's box ends with the space after it, and the column begins with one: a turn
    // is from the first work's top to the last one's end.)
    const from = Math.min(...works.map(({ middle, height }) => middle - height / 2));
    const to = Math.max(...works.map(({ middle, height }) => middle + height / 2));
    const tallest = Math.max(...works.map(({ height }) => height));
    length = goesRound(to - from, window.innerHeight, tallest) ? to - from : undefined;
    page.style.setProperty('--works-turns', length ? `${Math.round(length * TURNS)}px` : '');
    page.toggleAttribute('data-round', length !== undefined);
    // The same part of the column stays in the window, however long that now is.
    window.scrollTo({ top: turn && length ? (held / turn) * length : held, behavior: 'instant' });
    place();
  }

  function place() {
    raf = 0;
    if (!page) return;
    const { innerHeight, scrollY } = window;
    // Where the column stands in the page: its box is held in the window if it goes round.
    const scroll = scrollY - page.offsetTop;
    for (const work of works) {
      const shift = shiftOf(work.middle, scroll, innerHeight, work.speed, length);
      work.element.style.translate = `0 ${shift.toFixed(1)}px`;
    }
  }
  const wake = () => (raf ||= requestAnimationFrame(place));

  window.addEventListener(
    'scroll',
    () => {
      wake();
      clearTimeout(resting);
      resting = window.setTimeout(() => {
        const to = length && !current ? takenBack(window.scrollY, length) : undefined;
        if (to !== undefined) window.scrollTo({ top: to, behavior: 'instant' });
      }, RESTED);
    },
    { passive: true },
  );

  // Each comes in as it appears, and again on the next turn.
  const observer = new IntersectionObserver(
    (entries) => {
      for (const { target, isIntersecting } of entries)
        (target.closest<HTMLElement>('.work') ?? target).toggleAttribute('data-in', isIntersecting);
    },
    { threshold: 0.12 },
  );
  for (const { picture } of works) observer.observe(picture);

  /** The room an open picture has, and that of its words: beside it, on a phone under it. */
  function rooms(ratio: number): { picture: Box; words: Box } {
    const { clientWidth: width } = root;
    const height = window.innerHeight;
    if (phone.matches) {
      const side = (width * 20) / 320;
      const picture = within(
        { left: side, top: 0, width: width - 2 * side, height: height * 0.54 },
        ratio,
      );
      picture.top = 84;
      const top = picture.top + picture.height + 24;
      return {
        picture,
        words: { left: side, top, width: width - 2 * side, height: height - top - 16 },
      };
    }
    const side = (width * 26.5) / 1024;
    const top = Math.max(56, height * 0.07);
    const picture = within(
      { left: side, top, width: width * 0.7, height: height - 2 * top },
      ratio,
    );
    const left = picture.left + picture.width + side * 1.4;
    return {
      picture,
      words: {
        left,
        top: picture.top,
        width: width - left - side,
        height: height - picture.top - top / 2,
      },
    };
  }

  /** Says where the open work goes, from where it stands. */
  function aim(work: Work) {
    const from = work.element.getBoundingClientRect();
    const place = work.picture.parentElement?.getBoundingClientRect() ?? from;
    const { picture, words } = rooms(place.width / place.height);
    const { style } = work.element;
    style.setProperty('--grow', String(picture.width / place.width));
    style.setProperty('--grow-x', `${picture.left - place.left}px`);
    style.setProperty('--grow-y', `${picture.top - place.top}px`);
    for (const [name, value] of Object.entries(words))
      detail?.style.setProperty(`--detail-${name}`, `${value}px`);
  }

  function tell(work: Work) {
    if (!title || !text || !detail) return;
    const told = work.element.querySelector('.work-text')?.textContent ?? '';
    const name = work.element.querySelector('.work-title .sr-only')?.textContent ?? '';
    const letters = Math.max(inLetters(title, name), inLetters(text, told));
    text.hidden = told === '';
    detail.style.setProperty(
      '--letter-time',
      `${Math.min(14, TOLD_WITHIN / letters).toFixed(2)}ms`,
    );
    detail.hidden = false;
    detail.scrollTop = 0;
    // Laid out before they are let in, for them to arrive.
    detail.getBoundingClientRect();
    detail.dataset.told = '';
  }

  function open(work: Work) {
    if (current) return;
    current = work;
    aim(work);
    root.dataset.workOpen = '';
    delete work.element.dataset.closing;
    work.element.dataset.open = '';
    for (const image of work.picture.querySelectorAll('img')) image.sizes = '100vw';
    work.element.querySelector('.work-media')?.removeAttribute('inert');
    for (const { element } of works) element.inert = element !== work.element;
    tell(work);
    back?.focus({ preventScroll: true });
    // The browser's own way back closes it too.
    history.pushState({ work: works.indexOf(work) }, '');
  }

  function close() {
    const work = current;
    if (!work || !detail) return;
    current = undefined;
    const { element, picture } = work;
    // From where it was laid out large, it is again its small self, drawn large; then it goes home.
    delete element.dataset.grown;
    picture.getBoundingClientRect();
    element.dataset.closing = '';
    delete element.dataset.open;
    delete root.dataset.workOpen;
    delete detail.dataset.told;
    element.querySelector('.work-media')?.setAttribute('inert', '');
    // Back in its place it is a picture among others again: a silent one.
    for (const video of element.querySelectorAll('video')) video.muted = true;
    for (const other of works) other.element.inert = false;
    work.open.focus({ preventScroll: true });
    window.setTimeout(() => {
      if (!current) detail.hidden = true;
    }, 220);
  }

  for (const work of works) {
    work.open.addEventListener('click', () => open(work));
    work.picture.addEventListener('transitionend', (event) => {
      if (event.target !== work.picture || event.propertyName !== 'transform') return;
      if (work === current) work.element.dataset.grown = '';
      else delete work.element.dataset.closing;
    });
  }
  const leave = () => {
    if (current) history.back();
  };
  back.addEventListener('click', leave);
  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') leave();
  });
  window.addEventListener('popstate', close);

  let width = window.innerWidth;
  let height = window.innerHeight;
  window.addEventListener('resize', () => {
    // (A phone's bars come and go with the scroll: that changes nothing in the column.)
    if (window.innerWidth === width && Math.abs(window.innerHeight - height) < 120) {
      wake();
    } else if (!current) {
      measure();
    }
    width = window.innerWidth;
    height = window.innerHeight;
    if (current) aim(current);
  });
  measure();
}

if (!still()) {
  setupWorks();
  setupCardTilt();
}
