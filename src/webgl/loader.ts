// Entry point for <WebGLScene>. Decides whether each scene should run and, if so,
// loads three.js and the scene only when the host nears the viewport and the browser
// is idle. Until then, and whenever WebGL is off or fails, the HTML version shows.
//
// The host's `data-webgl-state` tracks progress for CSS and tests:
//   waiting → loading → running, or off / failed (with `data-webgl-reason`).
import { media, REDUCED_MOTION } from '../scripts/lib/preferences';
import { decide, hasWebGPU, readEnvironment } from './capabilities';
import { isSceneName, scenes, type SceneName } from './registry';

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

function setupScene(host: HTMLElement, name: SceneName) {
  let stop: (() => void) | undefined;

  async function start() {
    setState(host, 'loading');
    try {
      await whenIdle();
      if (host.hasAttribute('data-webgl-webgpu-only') && !(await hasWebGPU())) {
        setState(host, 'off', 'needs WebGPU');
        return;
      }
      const [{ mountStage }, scene] = await Promise.all([import('./stage'), scenes[name]()]);
      stop = await mountStage(host, scene, {
        onLost: () => setState(host, 'failed', 'GPU device lost'),
      });
      setState(host, 'running');
    } catch (error) {
      setState(host, 'failed', error instanceof Error ? error.message : String(error));
      console.warn(`WebGL scene “${name}” could not start; showing the HTML version.`, error);
    }
  }

  const decision = decide(readEnvironment(), {
    finePointer: host.hasAttribute('data-webgl-mouse-only'),
  });
  if (!decision.run) {
    setState(host, 'off', decision.reason);
    return;
  }
  setState(host, 'waiting');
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
  });
}

for (const host of document.querySelectorAll<HTMLElement>('[data-webgl-scene]')) {
  const name = host.dataset.webglScene;
  if (isSceneName(name)) setupScene(host, name);
  else setState(host, 'failed', `unknown scene “${name ?? ''}”`);
}
