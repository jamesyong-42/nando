import { media, REDUCED_MOTION } from './lib/preferences';
import { Spring } from './lib/spring';
import { acrossAndDown, Level, pictureSway } from './lib/sway';
import { TILT_PROPERTIES } from './lib/tilt';
import { tuned } from './tuning';

/** How quickly things follow the phone (radians per second): as a card does the pointer. */
const FOLLOW = 9;
/** Closer than this to where it is going, and slower than this, the sway is at rest. */
const REST = 0.002;
const REST_SPEED = 0.02;
const FIRST_FRAME = 1 / 60;
const LONGEST_FRAME = 1 / 20;

/**
 * What sways, and how far at most, in pixels: what is nearer to the eye goes further, and
 * what lies behind the page goes the other way. Of things that follow each other down the
 * page every second one lies a little deeper.
 */
const LAYERS: readonly { of: string; by: readonly [number, number] }[] = [
  { of: '.featured-work .project-card > .card-surface', by: [5, 9] },
  { of: '.home-statement', by: [-6, -6] },
  { of: '.hover-title-layer', by: [16, 16] },
  { of: '.intro-type', by: [-7, -7] },
  { of: '.intro-statement', by: [5, 5] },
  { of: '.intro-signature', by: [13, 13] },
  { of: '.case-header .project-meta, .case-header .marquee', by: [-5, -5] },
  { of: '.case-panels .panel:not(:has(.project-copy)) > .panel-content', by: [5, 9] },
  { of: '.case-panels .project-copy', by: [-5, -5] },
  { of: '.work-media', by: [5, 9] },
];

/** The cards whose picture also moves in its frame, by what of them is in `LAYERS`. */
const FRAMED = ':is(.project-card, .panel[data-lean], .work[data-lean]):not([data-lean="whole"])';

interface Layer {
  element: HTMLElement;
  by: number;
  /** The card it is of, if its picture is to move in its frame. */
  card: HTMLElement | undefined;
}

type Asks = typeof DeviceOrientationEvent & {
  requestPermission?: () => Promise<'granted' | 'denied' | 'default' | 'prompt'>;
};

/**
 * On a phone the page answers how it is held: tilted, its pictures and texts shift against
 * each other as things do that lie at different depths, and a picture moves in its frame
 * (lib/sway.ts). Only on touch screens; none of it with reduced motion.
 *
 * iPhones give a page the readings only where the visitor allows it, and ask them on a
 * press. The first press that leads nowhere is that press; once answered, the browser
 * keeps the answer for the visit.
 */
export function setupSway() {
  if (typeof DeviceOrientationEvent === 'undefined') return;
  const calm = media(REDUCED_MOTION);
  if (calm.matches) return;

  const layers = new Map<Element, Layer>();
  for (const { of, by } of LAYERS) {
    for (const [index, element] of document.querySelectorAll<HTMLElement>(of).entries()) {
      const card = element.closest<HTMLElement>(FRAMED);
      layers.set(element, { element, by: by[index % 2 ? 1 : 0], card: card ?? undefined });
    }
  }
  const near = new Set<Layer>();
  const level = new Level();
  const x = new Spring(FOLLOW, 1);
  const y = new Spring(FOLLOW, 1);
  const arrived = new Spring(FOLLOW / 3, 1);
  let to = { x: 0, y: 0 };
  let read = 0;
  let last = 0;
  let raf = 0;

  function clear({ element, card }: Layer) {
    element.style.removeProperty('translate');
    if (!card) return;
    for (const property of TILT_PROPERTIES) card.style.removeProperty(property);
    delete card.dataset.tilt;
  }

  function frame(now: number) {
    const seconds = Math.min((now - last) / 1000, LONGEST_FRAME);
    last = now;
    x.step(to.x, seconds);
    y.step(to.y, seconds);
    arrived.step(1, seconds);
    const strength = tuned('sway');
    for (const { element, by, card } of near) {
      const far = by * strength * arrived.value;
      element.style.translate = `${(x.value * far).toFixed(2)}px ${(y.value * far).toFixed(2)}px`;
      if (!card) continue;
      const style = pictureSway({ x: -x.value, y: -y.value }, arrived.value, strength);
      for (const [property, value] of Object.entries(style))
        card.style.setProperty(property, value);
      card.dataset.tilt = '';
    }
    const resting = [
      x.settle(to.x, REST, REST_SPEED),
      y.settle(to.y, REST, REST_SPEED),
      arrived.settle(1, REST, REST_SPEED),
    ].every(Boolean);
    raf = resting ? 0 : requestAnimationFrame(frame);
  }
  function wake() {
    if (raf) return;
    last = performance.now() - FIRST_FRAME * 1000;
    raf = requestAnimationFrame(frame);
  }

  // Only what is in the window, or about to be, is moved.
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const layer = layers.get(entry.target);
        if (!layer) continue;
        if (entry.isIntersecting) near.add(layer);
        else if (near.delete(layer)) clear(layer);
      }
      if (read) wake();
    },
    { rootMargin: '20%' },
  );

  function reading({ beta, gamma, timeStamp }: DeviceOrientationEvent) {
    // (A computer without the sensor says so once, with nothing.)
    if (beta === null || gamma === null) return;
    if (!read) for (const element of layers.keys()) observer.observe(element);
    const now = level.read(
      acrossAndDown(beta, gamma, screen.orientation.angle),
      read ? (timeStamp - read) / 1000 : 0,
    );
    read = timeStamp;
    if (now === to) return;
    to = now;
    wake();
  }
  /** (Listened to anew once it is allowed: a browser may look at that only then.) */
  function listen() {
    window.removeEventListener('deviceorientation', reading);
    window.addEventListener('deviceorientation', reading);
  }

  function stop() {
    window.removeEventListener('deviceorientation', reading);
    window.removeEventListener('click', ask, true);
    observer.disconnect();
    cancelAnimationFrame(raf);
    for (const layer of near) clear(layer);
    near.clear();
  }
  calm.addEventListener('change', () => {
    if (calm.matches) stop();
  });

  const asks = DeviceOrientationEvent as Asks;
  /** Asks for the readings. The browser refuses, without asking, where no press asked for it. */
  function request() {
    asks.requestPermission?.().then(
      (answer) => {
        // Not decided yet: some browsers give the readings all the same, and the others
        // ask at the next press.
        if (answer === 'granted' || answer === 'denied') {
          window.removeEventListener('click', ask, true);
        }
        if (answer !== 'denied') listen();
      },
      () => undefined,
    );
  }
  function ask(event: MouseEvent) {
    // A press that leads somewhere, or does something, is about that.
    const { target } = event;
    if (target instanceof Element && target.closest('a, button, input, summary, [data-press]')) {
      return;
    }
    if (read) window.removeEventListener('click', ask, true);
    else request();
  }
  if (!asks.requestPermission) {
    listen();
    return;
  }
  window.addEventListener('click', ask, true);
  // Allowed on an earlier page of this visit, it is allowed here.
  request();
}
