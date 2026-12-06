import { Timer, WebGPURenderer } from 'three/webgpu';
import { snapToPixels } from './pixels';
import type { PointerSample, SceneModule, Stage } from './types';

/** Above 2× the extra pixels cost far more than they show. */
const MAX_PIXEL_RATIO = 2;
/**
 * The longest step a scene simulates per frame. Long enough that physics keeps real
 * time down to 10 fps, short enough that a stall never makes it jump.
 */
const MAX_DELTA = 0.1;

export interface StageOptions {
  /** Called if the GPU device or WebGL context is lost after start-up. */
  onLost?: (() => void) | undefined;
}

/**
 * Creates a canvas inside `host`, runs the scene on it and resolves once the first
 * frame is drawn, with a function that tears everything down again.
 *
 * Rendering is on demand: the loop runs while the scene reports movement and sleeps
 * when it settles, when the host scrolls out of view and when the tab is hidden.
 * Rejects if neither WebGPU nor WebGL 2 can be initialised.
 */
export async function mountStage(
  host: HTMLElement,
  sceneModule: SceneModule,
  options: StageOptions = {},
): Promise<() => void> {
  const canvas = document.createElement('canvas');
  canvas.className = 'webgl-canvas';
  // WebGPU where available, otherwise WebGL 2: the renderer falls back by itself.
  const renderer = new WebGPURenderer({ canvas, alpha: true, antialias: true });
  await renderer.init();
  renderer.setClearColor(0x000000, 0);
  // Sizes passed to the renderer are device pixels (see resize).
  renderer.setPixelRatio(1);
  host.dataset.webglBackend = 'isWebGPUBackend' in renderer.backend ? 'webgpu' : 'webgl2';

  const selector = host.dataset.webglTargets;
  const targets =
    selector && host.parentElement
      ? [...host.parentElement.querySelectorAll<HTMLElement>(selector)]
      : [];
  const timer = new Timer();
  timer.connect(document);
  const pointerListeners: ((pointer: PointerSample) => void)[] = [];
  let width = 0;
  let height = 0;
  let ratio = 1;
  /** The canvas size in device pixels, as the ResizeObserver last reported it. */
  let devicePixels: ResizeObserverSize | undefined;
  let running = false;
  let visible = true;
  let stopped = false;

  const stage: Stage = {
    host,
    targets,
    renderer,
    get width() {
      return width;
    },
    get height() {
      return height;
    },
    get pixelRatio() {
      return ratio;
    },
    wake,
    onPointer(listener) {
      pointerListeners.push(listener);
    },
  };
  const scene = await sceneModule.create(stage);

  function frame(time: number) {
    timer.update(time);
    const moving = scene.frame(Math.min(timer.getDelta(), MAX_DELTA), timer.getElapsed());
    if (!moving) sleep();
  }
  function wake() {
    if (running || stopped || !visible || document.hidden) return;
    running = true;
    timer.reset();
    void renderer.setAnimationLoop(frame);
  }
  function sleep() {
    if (!running) return;
    running = false;
    void renderer.setAnimationLoop(null);
  }
  function resize() {
    const rect = host.getBoundingClientRect();
    ratio = Math.min(devicePixelRatio, MAX_PIXEL_RATIO);
    // The drawing buffer gets exactly the device pixels the canvas is shown in, so the
    // browser never resamples it. The observer reports them where it can; elsewhere
    // they are predicted from the layout box.
    const exact = ratio === devicePixelRatio ? devicePixels : undefined;
    const columns = exact?.inlineSize ?? snapToPixels(rect.left, rect.width, ratio).length;
    const rows = exact?.blockSize ?? snapToPixels(rect.top, rect.height, ratio).length;
    renderer.setSize(Math.max(1, columns), Math.max(1, rows), false);
    width = Math.max(1, columns) / ratio;
    height = Math.max(1, rows) / ratio;
    scene.resize(width, height);
  }

  // Pointer positions are reported relative to the host. Scrolling moves the host under
  // a still pointer, so it is reported as movement too.
  let client: { x: number; y: number; type: string } | undefined;
  function emit(inside: boolean) {
    if (!client) return;
    const rect = host.getBoundingClientRect();
    const sample = {
      x: client.x - rect.left,
      y: client.y - rect.top,
      time: performance.now(),
      inside,
      type: client.type,
    };
    for (const listener of pointerListeners) listener(sample);
  }
  const onPointerMove = (event: PointerEvent) => {
    client = { x: event.clientX, y: event.clientY, type: event.pointerType };
    emit(true);
  };
  const onScroll = () => emit(true);
  const onLeave = () => emit(false);
  const onVisibility = () => (document.hidden ? sleep() : wake());
  window.addEventListener('pointermove', onPointerMove, { passive: true });
  window.addEventListener('scroll', onScroll, { passive: true });
  document.documentElement.addEventListener('pointerleave', onLeave);
  document.addEventListener('visibilitychange', onVisibility);

  const resizeObserver = new ResizeObserver((entries) => {
    // Undefined in browsers without device-pixel boxes (Safari).
    const boxes: readonly ResizeObserverSize[] | undefined =
      entries.at(-1)?.devicePixelContentBoxSize;
    devicePixels = boxes?.[0];
    resize();
    // Redraw at the new size; the loop sleeps again straight away if nothing moves.
    wake();
  });
  const visibilityObserver = new IntersectionObserver((entries) => {
    const entry = entries.at(-1);
    if (!entry) return;
    visible = entry.isIntersecting;
    if (visible) wake();
    else sleep();
  });

  function stop() {
    if (stopped) return;
    stopped = true;
    sleep();
    resizeObserver.disconnect();
    visibilityObserver.disconnect();
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('scroll', onScroll);
    document.documentElement.removeEventListener('pointerleave', onLeave);
    document.removeEventListener('visibilitychange', onVisibility);
    scene.dispose();
    timer.dispose();
    canvas.remove();
    void renderer.dispose();
  }
  renderer.onDeviceLost = () => {
    stop();
    options.onLost?.();
  };

  // Draw the first frame before revealing the canvas, so the swap from HTML is seamless.
  host.append(canvas);
  resize();
  frame(performance.now());
  try {
    // Device-pixel boxes also change when the canvas snaps to the pixel grid differently,
    // or the window moves to a screen with another pixel ratio.
    resizeObserver.observe(host, { box: 'device-pixel-content-box' });
  } catch {
    resizeObserver.observe(host);
  }
  visibilityObserver.observe(host);
  return stop;
}
