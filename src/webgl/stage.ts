import { CanvasTarget, Timer, WebGPURenderer, type Camera, type Scene } from 'three/webgpu';
import { snapToPixels } from './pixels';
import type { PointerSample, SceneModule, Stage, Surface } from './types';

/** Above 2× the extra pixels cost far more than they show. */
const MAX_PIXEL_RATIO = 2;
/**
 * The longest step a scene simulates per frame. Long enough that physics keeps real
 * time down to 10 fps, short enough that a stall never makes it jump.
 */
const MAX_DELTA = 0.1;
/** The WebGL canvas shared by a scene's surfaces grows in steps of this many pixels. */
const GROW_STEP = 128;

const TOUCHES = ['touchstart', 'touchmove', 'touchend', 'touchcancel'] as const;

export interface StageOptions {
  /** Called if the GPU device or WebGL context is lost after start-up. */
  onLost?: (() => void) | undefined;
  /** Use the WebGL 2 backend even where WebGPU is available (`?webgl=2`). */
  forceWebGL?: boolean | undefined;
}

/** A surface's size: in CSS pixels, and in the device pixels of its drawing buffer. */
interface SurfaceSize {
  width: number;
  height: number;
  columns: number;
  rows: number;
  /** The drawing buffer no longer has this size. */
  stale: boolean;
}

/** How a surface's picture reaches its canvas; one implementation per backend. */
interface Painter {
  /** Draws the scene into a canvas of `columns` × `rows` device pixels. */
  draw(scene: Scene, camera: Camera, columns: number, rows: number, resize: boolean): void;
  /** Shrinks the canvas to almost nothing. */
  release(): void;
  dispose(): void;
}

/**
 * Observes an element's size in device pixels where the browser reports them. Those
 * boxes also change when the element snaps to the pixel grid differently, or the
 * window moves to a screen with another pixel ratio.
 */
function observeSize(observer: ResizeObserver, element: Element) {
  try {
    observer.observe(element, { box: 'device-pixel-content-box' });
  } catch {
    observer.observe(element);
  }
}

/** An entry's size in device pixels. Undefined in browsers without such boxes (Safari). */
function devicePixelBox(entry: ResizeObserverEntry | undefined): ResizeObserverSize | undefined {
  const boxes: readonly ResizeObserverSize[] | undefined = entry?.devicePixelContentBoxSize;
  return boxes?.[0];
}

/**
 * How many device pixels a length is shown in: what the observer counted, if that is the
 * length at this ratio to within a pixel, and otherwise what the layout predicts. A
 * browser that only pretends to a pixel ratio (a device mode) counts the screen's own
 * pixels, and a canvas sized by those is drawn at the wrong scale.
 */
function devicePixelCount(counted: number | undefined, predicted: number): number {
  return counted !== undefined && Math.abs(counted - predicted) <= 1 ? counted : predicted;
}

/**
 * Runs a scene and resolves once its first frame is drawn, with a function that tears
 * everything down again. The scene draws into one canvas that fills `host`, or, if its
 * module exports `surfaces`, into a canvas over each of its targets.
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
  const perTarget = sceneModule.surfaces === true;
  const flat = perTarget || sceneModule.flat === true;
  const canvas = document.createElement('canvas');
  canvas.className = 'webgl-canvas';
  // WebGPU where available, otherwise WebGL 2: the renderer falls back by itself.
  const renderer = new WebGPURenderer({
    canvas,
    alpha: true,
    // Flat pictures that smooth their own edges, and every canvas over a target: a
    // multisample buffer and a depth buffer would cost memory and show nothing.
    antialias: !flat,
    depth: !flat,
    forceWebGL: options.forceWebGL === true,
  });
  await renderer.init();
  const webgpu = 'isWebGPUBackend' in renderer.backend;
  renderer.setClearColor(0x000000, 0);
  // Sizes passed to the renderer are device pixels (see resize).
  renderer.setPixelRatio(1);
  host.dataset.webglBackend = webgpu ? 'webgpu' : 'webgl2';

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
  /** False until the scene exists: observers may fire while it is still being created. */
  let ready = false;
  let running = false;
  let visible = true;
  let stopped = false;

  // One canvas over each target, all drawn by this renderer. A canvas gets its full
  // drawing buffer when it is first drawn and gives it up on release().
  const hostTarget = renderer.getCanvasTarget();
  const surfaceSizes = new Map<Element, SurfaceSize>();
  const surfaceCleanups: (() => void)[] = [];
  const surfaceObserver = new ResizeObserver((entries) => {
    for (const entry of entries) {
      const size = surfaceSizes.get(entry.target);
      if (!size) continue;
      const scale = Math.min(devicePixelRatio, MAX_PIXEL_RATIO);
      const exact = scale === devicePixelRatio ? devicePixelBox(entry) : undefined;
      size.width = entry.contentRect.width;
      size.height = entry.contentRect.height;
      size.columns = devicePixelCount(exact?.inlineSize, Math.round(size.width * scale));
      size.rows = devicePixelCount(exact?.blockSize, Math.round(size.height * scale));
      size.stale = true;
    }
    wake();
  });

  /** WebGPU: the renderer draws straight into the canvas. */
  function directPainter(surfaceCanvas: HTMLCanvasElement): Painter {
    const target = new CanvasTarget(surfaceCanvas);
    return {
      draw(scene, camera, columns, rows, resize) {
        if (resize) target.setSize(columns, rows, false);
        renderer.setCanvasTarget(target);
        renderer.render(scene, camera);
        renderer.setCanvasTarget(hostTarget);
      },
      release: () => target.setSize(1, 1, false),
      dispose: () => target.dispose(),
    };
  }

  // WebGL 2: a context draws into its own canvas only. That canvas stays off the page
  // and grows to fit the largest surface; each picture is drawn in its top-left corner
  // and copied from there.
  const shared = { columns: 0, rows: 0 };
  function copyPainter(surfaceCanvas: HTMLCanvasElement): Painter {
    const context = surfaceCanvas.getContext('2d');
    if (!context) throw new Error('no 2D canvas to copy the picture into');
    return {
      draw(scene, camera, columns, rows, resize) {
        if (resize) {
          surfaceCanvas.width = columns;
          surfaceCanvas.height = rows;
          // Sizing a canvas resets its context. `copy` replaces what was there.
          context.globalCompositeOperation = 'copy';
        }
        if (columns > shared.columns || rows > shared.rows) {
          // In generous steps: targets often differ by a pixel or two.
          shared.columns = Math.max(shared.columns, Math.ceil(columns / GROW_STEP) * GROW_STEP);
          shared.rows = Math.max(shared.rows, Math.ceil(rows / GROW_STEP) * GROW_STEP);
          renderer.setSize(shared.columns, shared.rows, false);
        }
        renderer.setViewport(0, 0, columns, rows);
        renderer.setScissor(0, 0, columns, rows);
        renderer.setScissorTest(true);
        renderer.render(scene, camera);
        context.drawImage(canvas, 0, 0, columns, rows, 0, 0, columns, rows);
      },
      release() {
        surfaceCanvas.width = 1;
        surfaceCanvas.height = 1;
      },
      dispose() {
        // Nothing beyond the canvas itself.
      },
    };
  }

  function createSurface(element: HTMLElement): Surface {
    const surfaceCanvas = document.createElement('canvas');
    surfaceCanvas.className = 'webgl-surface';
    surfaceCanvas.width = 1;
    surfaceCanvas.height = 1;
    element.append(surfaceCanvas);
    const painter = webgpu ? directPainter(surfaceCanvas) : copyPainter(surfaceCanvas);
    const size: SurfaceSize = { width: 0, height: 0, columns: 0, rows: 0, stale: true };
    let allocated = false;
    // The canvas fills its target unless the page's CSS gives it another box.
    surfaceSizes.set(surfaceCanvas, size);
    observeSize(surfaceObserver, surfaceCanvas);
    surfaceCleanups.push(() => {
      painter.dispose();
      surfaceCanvas.remove();
    });
    const hide = () => surfaceCanvas.classList.remove('showing');
    return {
      element,
      canvas: surfaceCanvas,
      get width() {
        return size.width;
      },
      get height() {
        return size.height;
      },
      get columns() {
        return size.columns;
      },
      get rows() {
        return size.rows;
      },
      get aspect() {
        return size.rows > 0 ? size.columns / size.rows : 0;
      },
      render(scene, camera) {
        if (size.columns < 1 || size.rows < 1) return;
        painter.draw(scene, camera, size.columns, size.rows, !allocated || size.stale);
        allocated = true;
        size.stale = false;
        surfaceCanvas.classList.add('showing');
      },
      hide,
      release() {
        hide();
        if (allocated) painter.release();
        allocated = false;
      },
    };
  }

  const stage: Stage = {
    host,
    targets,
    surfaces: perTarget ? targets.map(createSurface) : [],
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
    if (!ready || running || stopped || !visible || document.hidden) return;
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
    if (perTarget) {
      // Nothing is drawn over the host itself; each surface follows its own target.
      width = rect.width;
      height = rect.height;
    } else {
      // The drawing buffer gets exactly the device pixels the canvas is shown in, so the
      // browser never resamples it. The observer reports them where it can; elsewhere
      // they are predicted from the layout box.
      const exact = ratio === devicePixelRatio ? devicePixels : undefined;
      const columns = devicePixelCount(
        exact?.inlineSize,
        snapToPixels(rect.left, rect.width, ratio).length,
      );
      const rows = devicePixelCount(
        exact?.blockSize,
        snapToPixels(rect.top, rect.height, ratio).length,
      );
      renderer.setSize(Math.max(1, columns), Math.max(1, rows), false);
      width = Math.max(1, columns) / ratio;
      height = Math.max(1, rows) / ratio;
    }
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
      clientX: client.x,
      clientY: client.y,
      time: performance.now(),
      inside,
      type: client.type,
    };
    for (const listener of pointerListeners) listener(sample);
  }
  const onPointerMove = (event: PointerEvent) => {
    // A finger's own events go on while the page scrolls under it; these end there.
    if (event.pointerType === 'touch') return;
    client = { x: event.clientX, y: event.clientY, type: event.pointerType };
    emit(true);
  };
  const onTouch = (event: TouchEvent) => {
    const [finger] = event.touches;
    if (finger) {
      client = { x: finger.clientX, y: finger.clientY, type: 'touch' };
      emit(true);
      return;
    }
    // Lifted, it is nowhere: the page may scroll on without it.
    emit(false);
    client = undefined;
  };
  const onScroll = () => emit(true);
  const onLeave = () => emit(false);
  const onVisibility = () => (document.hidden ? sleep() : wake());
  window.addEventListener('pointermove', onPointerMove, { passive: true });
  for (const type of TOUCHES) window.addEventListener(type, onTouch, { passive: true });
  window.addEventListener('scroll', onScroll, { passive: true });
  document.documentElement.addEventListener('pointerleave', onLeave);
  document.addEventListener('visibilitychange', onVisibility);

  const resizeObserver = new ResizeObserver((entries) => {
    devicePixels = devicePixelBox(entries.at(-1));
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
    surfaceObserver.disconnect();
    window.removeEventListener('pointermove', onPointerMove);
    for (const type of TOUCHES) window.removeEventListener(type, onTouch);
    window.removeEventListener('scroll', onScroll);
    document.documentElement.removeEventListener('pointerleave', onLeave);
    document.removeEventListener('visibilitychange', onVisibility);
    scene.dispose();
    timer.dispose();
    for (const cleanup of surfaceCleanups) cleanup();
    canvas.remove();
    void renderer.dispose();
  }
  renderer.onDeviceLost = () => {
    stop();
    options.onLost?.();
  };

  // Draw the first frame before revealing the canvas, so the swap from HTML is seamless.
  if (!perTarget) host.append(canvas);
  ready = true;
  resize();
  frame(performance.now());
  observeSize(resizeObserver, host);
  visibilityObserver.observe(host);
  return stop;
}
