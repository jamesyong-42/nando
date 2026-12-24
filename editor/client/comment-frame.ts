/**
 * The running page in the editor's frame, for a comment: how it is held as it is (its
 * clock, its motion, its scroll, what the pointer was over), and how its elements are
 * said (`describe`) so that a person and an agent can find them again. Nothing here
 * draws; the marks are client/comments.ts's.
 */
import type { Described, Frame, Point, Rect, Seen, Source } from '../lib/comment-schema.ts';
import { pageKind, ruleNamed, saysOf, SOURCES, type SourceRule } from '../lib/comment-source.ts';
import { ahead, shareIn, toUnits, whole } from '../lib/comments.ts';
import type { Space } from '../lib/document.ts';

export interface Framed {
  doc: Document;
  win: Window;
}

/** The clock the editor's integration gives a framed page (integration.ts, `HOLD`). */
interface Clock {
  hold(): void;
  release(): void;
}

/** The root's `data-comment-held`, set while the page is held (its styles are below), as the dataset names it. */
const HELD = 'commentHeld';
/** Set on what the pointer was over, in place of `:hover`. */
const HOVERED = 'data-comment-hover';

/**
 * While a page is held, its CSS animations stand still, and every element answers a
 * point: the page gives up the pointer on much of what it shows (its lettering's
 * holders, its lines), and a comment may be about any of it.
 */
const HELD_CSS = `
  html[data-comment-held] *, html[data-comment-held] *::before, html[data-comment-held] *::after {
    animation-play-state: paused !important;
    pointer-events: auto !important;
  }
`;

/** What the page must not hear of while it is held: the pointer leaving, a wheel, a key. */
const KEPT_FROM = [
  'pointerover',
  'pointerout',
  'pointerenter',
  'pointerleave',
  'pointermove',
  'pointerdown',
  'pointerup',
  'pointercancel',
  'mouseover',
  'mouseout',
  'mouseenter',
  'mouseleave',
  'mousemove',
  'mousedown',
  'mouseup',
  'click',
  'wheel',
  'touchstart',
  'touchmove',
  'touchend',
  'keydown',
  'keyup',
  'blur',
  'focusout',
] as const;

/** Documents whose `:hover` rules have their twins already. */
const twinned = new WeakSet<Document>();

/**
 * Gives every rule that speaks of `:hover` a twin that speaks of `[data-comment-hover]`,
 * so that what the pointer was over keeps its look when the pointer is taken away.
 */
function twinHover(doc: Document) {
  if (twinned.has(doc)) return;
  twinned.add(doc);
  interface Holder {
    cssRules: CSSRuleList;
    insertRule(rule: string, index?: number): number;
  }
  const visit = (holder: Holder) => {
    let rules: CSSRuleList;
    try {
      rules = holder.cssRules;
    } catch {
      return; // Another origin's sheet: not ours to read.
    }
    for (let at = 0; at < rules.length; at++) {
      const rule = rules[at] as CSSRule & { selectorText?: string; cssRules?: CSSRuleList };
      if (rule.cssRules && 'insertRule' in rule) visit(rule as unknown as Holder);
      const selector = rule.selectorText;
      if (!selector?.includes(':hover')) continue;
      const twin = selector.replaceAll(':hover', `[${HOVERED}]`);
      try {
        holder.insertRule(twin + rule.cssText.slice(selector.length), at + 1);
        at++;
      } catch {
        // A rule the browser will not take again as text: its hover is let go.
      }
    }
  };
  for (const sheet of doc.styleSheets) visit(sheet);
}

/**
 * Holds the page as it is: its frames and timers, its animations and videos, its scroll,
 * and the look of what the pointer was over. Gives what lets it go on.
 */
export function hold({ doc, win }: Framed): () => void {
  const root = doc.documentElement;
  const top = win.scrollY;
  const left = win.scrollX;

  const hovered = [...doc.querySelectorAll(':hover')];
  twinHover(doc);
  for (const element of hovered) element.setAttribute(HOVERED, '');

  const clock = (win as Window & { __editHold?: Clock }).__editHold;
  clock?.hold();

  const style = doc.createElement('style');
  style.textContent = HELD_CSS;
  doc.head.append(style);
  root.dataset.commentHeld = '';

  // CSS animations stand still by the rule above; transitions and what scripts animate, here.
  const paused = new Set<Animation>();
  const pause = () => {
    for (const animation of doc.getAnimations()) {
      if (animation.playState !== 'running' || 'animationName' in animation) continue;
      animation.pause();
      paused.add(animation);
    }
  };
  pause();
  // What starts once the page is held (a picture that arrives and fades in) is held too.
  const watch = window.setInterval(pause, 250);

  const rates = new Map<HTMLVideoElement, number>();
  for (const video of doc.querySelectorAll('video')) {
    if (video.paused) continue;
    rates.set(video, video.playbackRate);
    try {
      video.playbackRate = 0;
    } catch {
      video.pause();
    }
  }
  const drawings = [...doc.querySelectorAll('svg')].filter((svg) => !svg.animationsPaused());
  for (const svg of drawings) svg.pauseAnimations();

  win.scrollTo({ top, left, behavior: 'instant' });
  const stay = (event: Event) => {
    event.stopImmediatePropagation();
    if (win.scrollY !== top || win.scrollX !== left) {
      win.scrollTo({ top, left, behavior: 'instant' });
    }
  };
  const quiet = (event: Event) => {
    event.stopImmediatePropagation();
    if (event.cancelable && event.type !== 'blur' && event.type !== 'focusout') {
      event.preventDefault();
    }
  };
  win.addEventListener('scroll', stay, true);
  for (const type of KEPT_FROM)
    win.addEventListener(type, quiet, { capture: true, passive: false });

  return () => {
    window.clearInterval(watch);
    win.removeEventListener('scroll', stay, true);
    for (const type of KEPT_FROM) win.removeEventListener(type, quiet, true);
    for (const element of hovered) element.removeAttribute(HOVERED);
    for (const svg of drawings) svg.unpauseAnimations();
    for (const [video, rate] of rates) {
      if (video.playbackRate === 0) video.playbackRate = rate;
      else if (video.paused) void video.play().catch(() => undefined);
    }
    for (const animation of paused) {
      if (animation.playState === 'paused') animation.play();
    }
    delete root.dataset.commentHeld;
    style.remove();
    clock?.release();
  };
}

/** What scripts add to the page around its own elements: a comment is on what holds them. */
const ADDED = '.jelly-letter, .jelly-line, .heart-glyph, .sr-only';
/** What lies over the page and is not of it, for a point: the scenes' canvases, the cursor. */
const OVER =
  'canvas, .webgl-scene, .cursor-ring, .cursor-trail, .jelly-rules, .heart-words, [data-edit-overlay]';
/** Covers that fill the window and show only while they work. */
const COVERS = '.wash, .wash-runway, .page-edge, .scroll-cue, .hover-title-layer, .gate-bar';
/** Class names that say a state, not what an element is. */
const STATE = /^(is-|has-|jelly-|showing$|on$|active$|playing$|started$|open$|visible$|over$)/;
/** Tags whose own box says little: a comment made on one is taken for what holds it. */
const INLINE = new Set(['SPAN', 'EM', 'STRONG', 'B', 'I', 'BR', 'SMALL', 'SOURCE', 'PATH', 'G']);

const PANEL_KINDS: Record<string, string> = {
  copy: 'a text',
  image: 'a picture',
  clip: 'a clip',
  film: 'a film',
  slides: 'a slideshow',
  sequence: 'a sequence',
};

const boxOf = (element: Element): Rect => {
  const { left, top, width, height } = element.getBoundingClientRect();
  return whole([left, top, width, height]);
};

/** The part of an element that shows: its box, cut off by whatever holds it and clips. */
function shownBox(element: Element, win: Window): Rect {
  let { left, top, right, bottom } = element.getBoundingClientRect();
  for (let at = element.parentElement; at && at.tagName !== 'HTML'; at = at.parentElement) {
    const style = win.getComputedStyle(at);
    if (style.overflowX === 'visible' && style.overflowY === 'visible') continue;
    const box = at.getBoundingClientRect();
    left = Math.max(left, box.left);
    top = Math.max(top, box.top);
    right = Math.min(right, box.right);
    bottom = Math.min(bottom, box.bottom);
  }
  return whole([left, top, Math.max(0, right - left), Math.max(0, bottom - top)]);
}

const classesOf = (element: Element) =>
  [...element.classList].filter((name) => !STATE.test(name) && /^[\w-]+$/.test(name));

const short = (element: Element) =>
  [element.tagName.toLowerCase(), ...classesOf(element).slice(0, 3)].join('.');

function shown(element: Element): boolean {
  return element.checkVisibility({ opacityProperty: true, visibilityProperty: true });
}

/** Whether an element puts something of its own on the screen: a picture, words, a ground. */
function paints(element: Element, win: Window): boolean {
  if (/^(IMG|VIDEO|PICTURE|SVG|IFRAME|INPUT|TEXTAREA|BUTTON|A)$/i.test(element.tagName))
    return true;
  for (const node of element.childNodes) {
    if (node.nodeType === 3 && node.textContent?.trim()) return true;
  }
  const style = win.getComputedStyle(element);
  const ground = style.backgroundColor;
  const clear = ground === 'transparent' || /,\s*0\)$/.test(ground) || /\/\s*0\)$/.test(ground);
  return !clear || style.backgroundImage !== 'none' || Number.parseFloat(style.borderTopWidth) > 0;
}

/** What of the page lies at a point of the window, the topmost first. */
function under({ doc }: Framed, [x, y]: Point): Element[] {
  return doc.elementsFromPoint(x, y).filter((element) => {
    if (element === doc.documentElement || element === doc.body) return false;
    if (element.closest(OVER)) return false;
    // A cover counts while it covers: the wash only as it goes over the page.
    const cover = element.closest(COVERS);
    if (cover && !('wash' in doc.documentElement.dataset && cover.matches('.wash'))) return false;
    return shown(element);
  });
}

/** A drawing is taken whole; a letter, for its line. */
function taken(element: Element | undefined): Element | undefined {
  let picked = element;
  while (
    picked?.parentElement &&
    (picked.matches(ADDED) || INLINE.has(picked.tagName.toUpperCase()) || picked.closest('svg'))
  ) {
    if (picked.tagName.toLowerCase() === 'svg') break;
    picked = picked.parentElement;
  }
  return picked === element?.ownerDocument.body ? undefined : picked;
}

/**
 * The element to take a comment at a point of the window: the topmost that shows something
 * there, and on the page's bare ground the part of the page the point is in.
 */
export function elementAt(framed: Framed, point: Point): Element | undefined {
  const all = under(framed, point);
  return taken(all.find((element) => paints(element, framed.win)) ?? all[0]);
}

/** What shows something at a point: nothing on the page's bare ground. */
export function shownAt(framed: Framed, point: Point): Element | undefined {
  return taken(under(framed, point).find((element) => paints(element, framed.win)));
}

/**
 * What an arrow means whose head lies on bare ground: the first thing on its way on that
 * shows something, and how far on it is (`ahead`, editor/lib/comments.ts).
 */
export function aimedAt(
  framed: Framed,
  from: Point,
  to: Point,
): { element: Element; by: number } | undefined {
  if (shownAt(framed, to)) return undefined;
  for (const { at, by } of ahead(from, to)) {
    const element = shownAt(framed, at);
    if (element) return { element, by };
  }
  return undefined;
}

/** What holds an element, for a comment that means more than it: never the page as a whole. */
export function holderOf(element: Element): Element | undefined {
  const holder = element.parentElement;
  return !holder || holder.tagName === 'BODY' || holder.tagName === 'HTML' ? undefined : holder;
}

/**
 * A selector that finds the element, and only it, on the page as it is.
 * @param part The part of the content it belongs to: the selector says which of its kind
 *   that is, so that another one like it, added later, is not taken for it.
 */
export function selectorOf(element: Element, part?: Element): string {
  const doc = element.ownerDocument;
  const parts: string[] = [];
  let passed = part === undefined;
  for (let at: Element | null = element; at && at !== doc.body; at = at.parentElement) {
    const tag = at.tagName.toLowerCase();
    if (at.id && /^[\w-]+$/.test(at.id)) {
      parts.unshift(`${tag}#${at.id}`);
      break;
    }
    let step = [tag, ...classesOf(at)].join('.');
    const same = at.parentElement
      ? [...at.parentElement.children].filter((sibling) => sibling.tagName === at.tagName)
      : [];
    // Its place is said only where its name does not tell it from its neighbours.
    const alike = same.filter((sibling) => sibling.matches(step));
    if (alike.length > 1 || at === part) step += `:nth-of-type(${same.indexOf(at) + 1})`;
    parts.unshift(step);
    passed ||= at === part;
    const selector = parts.join(' > ');
    if (passed && parts.length > 1 && doc.querySelectorAll(selector).length === 1) return selector;
  }
  return parts.join(' > ');
}

/** The element a description was made of, if the page still has it. */
export function find(doc: Document, described: Described): Element | undefined {
  let found: Element | null;
  try {
    found = doc.querySelector(described.selector);
  } catch {
    return undefined;
  }
  // The same place may hold something else by now: it has to be the same kind of thing.
  return found?.tagName.toLowerCase() === described.tag ? found : undefined;
}

function wordsOf(element: Element, most: number): string | undefined {
  const walker = element.ownerDocument.createTreeWalker(element, 4);
  let said = '';
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    // The letters a script sets one by one are said once, by the copy kept beside them.
    if (node.parentElement?.closest('[aria-hidden="true"]') && element.querySelector('.sr-only')) {
      continue;
    }
    said += `${node.textContent ?? ''} `;
  }
  const text = said.replaceAll(/\s+/g, ' ').trim();
  if (text === '') return undefined;
  return text.length > most ? `${text.slice(0, most - 1)}…` : text;
}

/** The rule whose part an element is, or is nearest inside of. */
function sourceOf(element: Element, path: string): { source: Source; part: Element } | undefined {
  const kind = pageKind(path);
  let best: { rule: SourceRule; part: Element; depth: number } | undefined;
  for (const rule of SOURCES) {
    if (!rule.pages.includes(kind)) continue;
    const part = element.closest(rule.closest);
    if (!part) continue;
    let depth = 0;
    for (let at: Element | null = element; at && at !== part; at = at.parentElement) depth++;
    if (!best || depth < best.depth) best = { rule, part, depth };
  }
  if (!best) return undefined;
  const { rule, part } = best;
  const index = rule.among
    ? [...element.ownerDocument.querySelectorAll(rule.among)].indexOf(part)
    : -1;
  const own = rule.dealt ? Number(part.getAttribute('data-featured') ?? index) : index;
  const place = rule.dealt ? Number((part as HTMLElement).style.getPropertyValue('--place')) : own;
  return {
    source: {
      rule: rule.name,
      ...(own >= 0 ? { index: own } : {}),
      ...(place === own ? {} : { place }),
    },
    part,
  };
}

function plainName(element: Element): string {
  const tag = element.tagName.toLowerCase();
  const label = element.getAttribute('aria-label') ?? wordsOf(element, 40);
  const quoted = label ? ` “${label}”` : '';
  if (tag === 'a') return `the link${quoted}`;
  if (tag === 'button') return `the button${quoted}`;
  if (/^h[1-6]$/.test(tag)) return `the heading${quoted}`;
  if (tag === 'img' || tag === 'picture') return 'the picture';
  if (tag === 'video') return 'the video';
  if (tag === 'p') return `the paragraph${quoted}`;
  if (tag === 'nav') return `the menu${quoted}`;
  if (tag === 'svg') return 'the drawing';
  return `\`${short(element)}\``;
}

function nameOf(element: Element, sourced: ReturnType<typeof sourceOf>): string {
  if (!sourced) return plainName(element);
  const rule = ruleNamed(sourced.source.rule);
  let says = saysOf(sourced.source);
  if (rule?.name === 'panel') {
    const kind = [...sourced.part.classList]
      .map((name) => PANEL_KINDS[name.replace(/^panel-/, '')])
      .find(Boolean);
    if (kind) says += `, ${kind}`;
  }
  if (rule?.name === 'card' || rule?.name === 'row') {
    const title = sourced.part.getAttribute('data-wash') ?? wordsOf(sourced.part, 40);
    if (title) says += `, “${title}”`;
  }
  // What only wraps the part has the part's box, and is called by its name.
  if (sourced.part === element || sameBox(sourced.part, element)) return says;
  return `${plainName(element)} in ${says.replace(/, an? [a-z]+$/, '')}`;
}

function sameBox(a: Element, b: Element): boolean {
  const [ax, ay, aw, ah] = boxOf(a);
  const [bx, by, bw, bh] = boxOf(b);
  return Math.abs(ax - bx) + Math.abs(ay - by) + Math.abs(aw - bw) + Math.abs(ah - bh) <= 2;
}

const ATTRIBUTES = [
  'id',
  'href',
  'alt',
  'aria-label',
  'role',
  'data-card',
  'data-desk-motion',
  'data-phone-motion',
  'data-motion',
  'data-webgl-scene',
];

function attributesOf(element: Element, win: Window): Record<string, string> {
  const kept: Record<string, string> = {};
  for (const name of ATTRIBUTES) {
    const value = element.getAttribute(name);
    if (value !== null && value !== '') kept[name] = value.slice(0, 300);
  }
  const media = element.matches('img, video')
    ? element
    : element.querySelector(':scope > img, :scope > video, :scope > picture > img');
  if (media) {
    const from =
      (media as HTMLImageElement).currentSrc ||
      media.getAttribute('src') ||
      media.getAttribute('data-src') ||
      '';
    // The file's path on the site: under public/ in the repository.
    if (from) kept.file = from.replace(win.location.origin, '').slice(0, 300);
  }
  return kept;
}

function stylesOf(element: Element, win: Window): Record<string, string> {
  const style = win.getComputedStyle(element);
  const kept: Record<string, string> = {};
  const lettered = wordsOf(element, 8) !== undefined;
  if (lettered) {
    kept.font = `${style.fontWeight} ${style.fontSize}/${style.lineHeight} ${style.fontFamily.split(',')[0] ?? ''}`;
    kept.color = style.color;
    if (style.letterSpacing !== 'normal') kept['letter-spacing'] = style.letterSpacing;
    if (style.textTransform !== 'none') kept['text-transform'] = style.textTransform;
    if (style.textAlign !== 'start') kept['text-align'] = style.textAlign;
    // The site's scenes draw lettering on a canvas and keep the HTML's paint back.
    if (/,\s*0\)$/.test(style.webkitTextFillColor))
      kept['drawn-by'] = 'a WebGL canvas, not the HTML';
  }
  const others: [string, string, string][] = [
    ['opacity', style.opacity, '1'],
    ['transform', style.transform, 'none'],
    ['position', style.position, 'static'],
    ['z-index', style.zIndex, 'auto'],
    ['border-radius', style.borderRadius, '0px'],
    ['mix-blend-mode', style.mixBlendMode, 'normal'],
    ['background-color', style.backgroundColor, 'rgba(0, 0, 0, 0)'],
  ];
  for (const [name, value, plain] of others) if (value !== plain) kept[name] = value.slice(0, 120);
  if (element.matches('img, video') && style.objectFit !== 'fill') {
    kept['object-fit'] = `${style.objectFit} ${style.objectPosition}`;
  }
  return kept;
}

/** What is known of the frame that a description needs. */
export interface Where extends Framed {
  path: string;
  canvas: Frame['canvas'];
}

/** An element, said for the record: what it is called, where it is, what it is drawn from. */
export function describe(element: Element, where: Where): Described {
  const sourced = sourceOf(element, where.path);
  const all = boxOf(element);
  const box = shownBox(element, where.win);
  const cut = all.some((value, at) => Math.abs(value - (box[at] ?? 0)) > 1);
  const units = toUnits(box, where.canvas);
  const within: string[] = [];
  for (let at = element.parentElement; at && within.length < 6; at = at.parentElement) {
    if (at.tagName === 'BODY' || at.tagName === 'MAIN') break;
    within.push(short(at));
  }
  const text = wordsOf(element, 280);
  const attributes = attributesOf(element, where.win);
  const styles = stylesOf(element, where.win);
  return {
    selector: selectorOf(element, sourced?.part),
    tag: element.tagName.toLowerCase(),
    classes: classesOf(element),
    name: nameOf(element, sourced),
    ...(text ? { text } : {}),
    box,
    ...(units ? { units } : {}),
    ...(cut ? { whole: all } : {}),
    within,
    ...(Object.keys(attributes).length > 0 ? { attributes } : {}),
    ...(Object.keys(styles).length > 0 ? { styles } : {}),
    ...(sourced ? { source: sourced.source } : {}),
  };
}

/** What a comment's text lists of a page beside the parts its content names. */
const LANDMARKS =
  'nav.site-nav, footer.page-footer, .all-projects, .intro-type, .intro-signature, .sound-indicator';

/** The parts of the page: those its content names (comment-source.ts), and its landmarks. */
function parts(doc: Document, path: string): Element[] {
  const kind = pageKind(path);
  const found = new Set<Element>();
  for (const rule of SOURCES) {
    if (!rule.pages.includes(kind) || rule.name === 'carried rule') continue;
    for (const element of doc.querySelectorAll(rule.among ?? rule.closest)) found.add(element);
  }
  for (const element of doc.querySelectorAll(LANDMARKS)) found.add(element);
  return [...found];
}

function canvasOf({ doc, win }: Framed, space: Space): Frame['canvas'] {
  const window: Rect = [0, 0, win.innerWidth, win.innerHeight];
  let best: { element: Element; area: number } | undefined;
  for (const element of doc.querySelectorAll('.composition')) {
    if (element.closest('.wash')) continue;
    const box = boxOf(element);
    const area = shareIn(box, window) * box[2] * box[3];
    if (area > 0 && (!best || area > best.area)) best = { element, area };
  }
  if (!best) return undefined;
  const [left, top, width] = boxOf(best.element);
  return {
    selector: short(best.element),
    left,
    top,
    unit: Math.round((width / (space === 'phone' ? 320 : 1024)) * 10000) / 10000,
  };
}

/**
 * The page's query, with the deal its gallery shows (src/scripts/lib/deal.ts): opened
 * with it, the page has every card where it was.
 */
function queryOf({ doc, win }: Framed): string {
  const query = win.location.search;
  if (!doc.querySelector('.featured-work.dealt') || /[?&]deal=/.test(query)) return query;
  const dealt = win.sessionStorage.getItem('deal');
  return dealt ? `${query ? `${query}&` : '?'}deal=${encodeURIComponent(dealt)}` : query;
}

/** The frame as it is held: where, at what size, in what state, and what of the page it shows. */
export function frameOf(framed: Framed, pointer: Point | undefined): Frame {
  const { doc, win } = framed;
  const space: Space = win.innerWidth <= 700 ? 'phone' : 'desktop';
  const path = win.location.pathname;
  const canvas = canvasOf(framed, space);
  const where: Where = { ...framed, path, canvas };
  const window: Rect = [0, 0, win.innerWidth, win.innerHeight];

  const inWindow: Seen[] = [];
  for (const element of parts(doc, path)) {
    const box = shownBox(element, win);
    const share = shareIn(boxOf(element), window);
    if (share <= 0 || box[2] <= 0 || box[3] <= 0 || !shown(element)) continue;
    const said = describe(element, where);
    const words = wordsOf(element, 70);
    // What is called by its words is not said twice.
    const text = words && said.name.includes(words.replace(/…$/, '')) ? undefined : words;
    inWindow.push({
      name: said.name,
      selector: said.selector,
      box,
      ...(said.units ? { units: said.units } : {}),
      shown: Math.round(share * 100) / 100,
      ...(text ? { text } : {}),
      ...(said.source ? { source: said.source } : {}),
    });
  }
  inWindow.sort((a, b) => a.box[1] - b.box[1] || a.box[0] - b.box[0]);

  const state: Record<string, string> = {};
  for (const [name, value] of Object.entries(doc.documentElement.dataset)) {
    if (name === HELD || name.startsWith('comment') || value === undefined) continue;
    state[`data-${name.replaceAll(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`] =
      value.slice(0, 200);
  }
  const over = pointer && elementAt(framed, pointer);
  return {
    path,
    query: queryOf(framed),
    title: doc.title.slice(0, 200),
    space,
    window: [win.innerWidth, win.innerHeight],
    scroll: Math.round(win.scrollY),
    scrollMax: Math.max(0, doc.documentElement.scrollHeight - win.innerHeight),
    ratio: win.devicePixelRatio,
    ...(canvas ? { canvas } : {}),
    seconds: Math.round(win.performance.now()) / 1000,
    state,
    scenes: [...doc.querySelectorAll<HTMLElement>('.webgl-scene[data-webgl-scene]')]
      .slice(0, 24)
      .map((host) => ({
        name: host.dataset.webglScene ?? '',
        state: host.dataset.webglState ?? 'not started',
        ...(host.dataset.webglBackend ? { backend: host.dataset.webglBackend } : {}),
        drawing: 'webglActive' in host.dataset,
      })),
    playing: [...doc.querySelectorAll('video')]
      .filter((video) => !video.paused && shareIn(boxOf(video), window) > 0)
      .slice(0, 24)
      .map((video) => ({
        name: describe(video, where).name,
        src: (video.currentSrc || video.src).replace(win.location.origin, '').slice(0, 300),
        seconds: Math.round(video.currentTime * 10) / 10,
      })),
    ...(pointer
      ? { pointer: { at: whole(pointer), ...(over ? { over: describe(over, where) } : {}) } }
      : {}),
    inWindow: inWindow.slice(0, 60),
  };
}

/** The parts of the page that lie in a box, the most of each first; never a part and what holds it. */
export function partsIn(box: Rect, where: Where, most = 8): Described[] {
  const candidates = [
    ...parts(where.doc, where.path),
    ...where.doc.querySelectorAll('main p, main h1, main h2, main img, main video, a, button'),
  ];
  const inside: { element: Element; share: number; area: number }[] = [];
  for (const element of new Set(candidates)) {
    const its = shownBox(element, where.win);
    if (its[2] <= 0 || its[3] <= 0 || !shown(element)) continue;
    const share = shareIn(its, box);
    if (share >= 0.5) inside.push({ element, share, area: its[2] * its[3] });
  }
  // Of a part and what is in it, the larger says both.
  const outer = inside.filter(
    (one) => !inside.some((other) => other !== one && other.element.contains(one.element)),
  );
  outer.sort((a, b) => b.share - a.share || b.area - a.area);
  return outer.slice(0, most).map(({ element }) => describe(element, where));
}

/** What a stroke passes over: the elements at a few of its points, each once. */
export function passedOver(points: readonly Point[], where: Where, most = 6): Described[] {
  const step = Math.max(1, Math.floor(points.length / 10));
  const seen = new Set<Element>();
  points.forEach((point, at) => {
    if (at % step !== 0 && at !== points.length - 1) return;
    const element = elementAt(where, point);
    if (element) seen.add(element);
  });
  return [...seen].slice(0, most).map((element) => describe(element, where));
}
