// Entry point for <WebGLScene>. Decides whether each scene should run and, if so,
// loads three.js and the scene only when the host nears the viewport and the browser
// is idle. Until then, and whenever WebGL is off or fails, the HTML version shows.
//
// The host's `data-webgl-state` tracks progress for CSS and tests:
//   waiting → loading → running, or off / failed (with `data-webgl-reason`).
import { pageLoading, SHARE } from '../scripts/lib/loading';
import { media, REDUCED_MOTION, still } from '../scripts/lib/preferences';
import { decide, readEnvironment } from './capabilities';
import { isSceneName, scenes, type SceneName } from './registry';
import { atlasFiles, hasAtlas } from './scenes/lettering/files';

type State = 'waiting' | 'loading' | 'running' | 'off' | 'failed';

function setState(host: HTMLElement, state: State, reason?: string) {
  host.dataset.webglState = state;
  if (reason) host.dataset.webglReason = reason;
  else delete host.dataset.webglReason;
}

function whenIdle() {
  return new Promise<void>((resolve) => {
    if ('requestIdleCallback' in window) requestIdleCallback(() => resolve(), { timeout: 1500 });
    else setTimeout(resolve, 200);
  });
}

/**
 * The lettering a scene will redraw: the same elements the scene itself reads the font
 * weight of (`create` in titles, text and wash). Keep the two in step.
 */
function lettering(host: HTMLElement, name: SceneName): Element[] {
  const parent = host.parentElement;
  if (!parent) return [];
  const selector = host.dataset.webglTargets;
  const targets = selector ? [...parent.querySelectorAll(selector)] : [];
  if (name === 'text') return targets;
  if (name === 'titles') return [targets[0] ?? parent];
  if (name === 'wash') return [...parent.querySelectorAll('.wash-title')];
  return [];
}

/**
 * Asks for the font atlases a scene needs as it starts to load, beside three.js. Left to
 * the scene they would wait for all of three.js first: seconds of bare page on a slow line.
 * What the page opens with goes first, its headline before its copy; the rest follows.
 */
function fetchAtlases(host: HTMLElement, name: SceneName, urgent: boolean) {
  const rank = urgent ? (name === 'text' ? 1 : 0) : 2;
  const weights = lettering(host, name).map((element) =>
    Number(getComputedStyle(element).fontWeight),
  );
  for (const weight of new Set(weights)) {
    if (!hasAtlas(weight)) continue;
    // A failure is the scene's to report: it asks again.
    const files = atlasFiles(weight, rank).catch(() => undefined);
    if (urgent && !awaited.has(weight)) {
      awaited.add(weight);
      pageLoading.until(SHARE.atlas, outOfPatience ? Promise.race([files, outOfPatience]) : files);
    }
  }
}

/** How long the opening page's gate waits for the scenes on a phone, in milliseconds. */
const PATIENCE = 4000;
/**
 * On a phone's slow line the scenes can take ten seconds to come. The gate waits for them
 * this long and no longer: the page then opens with its HTML's own entrance, and does
 * without the scenes it was waiting for.
 */
const outOfPatience =
  'gate' in document.documentElement.dataset && !media('(pointer: fine) and (hover: hover)').matches
    ? new Promise<void>((resolve) => setTimeout(resolve, PATIENCE))
    : undefined;

/** The atlases the page waits for before it opens (src/scripts/gate.ts), each once. */
const awaited = new Set<number>();
/** three.js has arrived, or will not: said once, by the first scene the page waits for. */
let engineArrived: (() => void) | undefined;

function setupScene(host: HTMLElement, name: SceneName) {
  let stop: (() => void) | undefined;

  /** What the page waits for, if it waits for this scene: three.js, and the scene drawing. */
  let arrived: { engine: () => void; scene: () => void } | undefined;
  /** The page has opened without this scene: it does not start any more. */
  let late = false;
  const isLate = () => late;

  async function start() {
    setState(host, 'loading');
    try {
      // A scene the page is waiting for starts at once; the others when there is time.
      if (!urgent) {
        fetchAtlases(host, name, false);
        await whenIdle();
      }
      const [{ mountStage }, scene] = await Promise.all([import('./stage'), scenes[name]()]);
      arrived?.engine();
      if (isLate()) return;
      stop = await mountStage(host, scene, {
        onLost: () => setState(host, 'failed', 'GPU device lost'),
        forceWebGL: environment.forceWebGL,
      });
      if (isLate()) {
        stop();
        return;
      }
      setState(host, 'running');
    } catch (error) {
      if (isLate()) return;
      setState(host, 'failed', error instanceof Error ? error.message : String(error));
      console.warn(`WebGL scene “${name}” could not start; showing the HTML version.`, error);
    }
    arrived?.engine();
    arrived?.scene();
  }

  const environment = readEnvironment();
  const decision = decide(environment);
  if (!decision.run) {
    setState(host, 'off', decision.reason);
    return;
  }
  const needs = host.dataset.webglWhen;
  if (needs && !document.querySelector(needs)) {
    setState(host, 'off', 'nothing to do on this page');
    return;
  }
  setState(host, 'waiting');
  const selector = host.dataset.webglUrgentWhen;
  const urgent = Boolean(selector && document.querySelector(selector));
  if (urgent) {
    // Said now, before anything is loaded: a page that opens behind a gate has to know
    // from the start what it waits for.
    engineArrived ??= pageLoading.wait(SHARE.engine);
    arrived = { engine: engineArrived, scene: pageLoading.wait(SHARE.scene) };
    fetchAtlases(host, name, true);
    void outOfPatience?.then(() => {
      if (host.dataset.webglState === 'running') return;
      late = true;
      setState(host, 'off', 'slow to load');
      arrived?.engine();
      arrived?.scene();
    });
  }
  const observer = new IntersectionObserver(
    (entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      void start();
    },
    { rootMargin: '25%' },
  );
  observer.observe(host);

  // Turning on reduced motion stops the scene and restores the HTML version.
  media(REDUCED_MOTION).addEventListener('change', (event) => {
    if (!event.matches || host.dataset.webglState === 'off') return;
    observer.disconnect();
    stop?.();
    setState(host, 'off', 'prefers-reduced-motion');
    arrived?.engine();
    arrived?.scene();
  });
}

for (const host of document.querySelectorAll<HTMLElement>('[data-webgl-scene]')) {
  const name = host.dataset.webglScene;
  // At rest (the editor's page), the page is its HTML: say so, for the CSS that waits.
  if (still()) setState(host, 'off', 'still');
  else if (isSceneName(name)) setupScene(host, name);
  else setState(host, 'failed', `unknown scene “${name ?? ''}”`);
}
