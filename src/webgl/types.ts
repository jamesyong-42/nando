import type { Camera, Scene, WebGPURenderer } from 'three/webgpu';

/** What a scene gets from the stage that hosts it (see stage.ts). */
export interface Stage {
  /** The `[data-webgl-scene]` element. The canvas fills it, unless the scene has surfaces. */
  readonly host: HTMLElement;
  /** Elements matching `data-webgl-targets`, looked up next to the host. */
  readonly targets: readonly HTMLElement[];
  /** One per target, in the same order, if the scene module exports `surfaces`. */
  readonly surfaces: readonly Surface[];
  readonly renderer: WebGPURenderer;
  /** Host size in CSS pixels. */
  readonly width: number;
  readonly height: number;
  /** Device pixels per CSS pixel, capped for performance. */
  readonly pixelRatio: number;
  /** Starts the render loop. It sleeps again once `frame` returns false. */
  wake(): void;
  /** Pointer movement in host coordinates, including when the page scrolls under it. */
  onPointer(listener: (pointer: PointerSample) => void): void;
}

/**
 * A canvas the stage keeps over one target element. It fills the element unless the
 * page's CSS gives it another box (lettering gets room around it, see webgl.css). It
 * shows from its next `render` until `hide`; hidden, the page's own content shows.
 */
export interface Surface {
  readonly element: HTMLElement;
  readonly canvas: HTMLCanvasElement;
  /** The canvas's size in CSS pixels, before any transforms. */
  readonly width: number;
  readonly height: number;
  /** The size of its drawing buffer, in the device pixels the canvas is shown in. */
  readonly columns: number;
  readonly rows: number;
  /** Width / height of the canvas; 0 while the element is not laid out. */
  readonly aspect: number;
  /** Draws into this surface's canvas and shows it. */
  render(scene: Scene, camera: Camera): void;
  /** Hides the canvas again. */
  hide(): void;
  /** Hides the canvas and gives up its drawing buffer until the next render. */
  release(): void;
}

export interface PointerSample {
  /** Position relative to the host's top-left corner, in CSS pixels. */
  x: number;
  y: number;
  /** The same position relative to the viewport. */
  clientX: number;
  clientY: number;
  /** `performance.now()` timestamp. */
  time: number;
  /** False when the pointer left the window. */
  inside: boolean;
  type: string;
}

export interface SceneInstance {
  /** Called on mount and whenever the host changes size (CSS pixels). */
  resize(width: number, height: number): void;
  /** Advances and draws one frame. Return false when nothing moves, so the loop can sleep. */
  frame(delta: number, elapsed: number): boolean;
  dispose(): void;
}

/** A scene module (src/webgl/scenes/<name>/index.ts) exports `create`. */
export interface SceneModule {
  create(stage: Stage): SceneInstance | Promise<SceneInstance>;
  /**
   * Draw into a canvas over each target (`Stage.surfaces`) instead of one over the host.
   * WebGPU draws straight into those canvases; WebGL 2 draws in its own canvas and
   * copies each picture across.
   */
  surfaces?: boolean;
  /**
   * The scene draws flat shapes whose edges it smooths itself (lettering from a distance
   * field), so its canvas gets no multisample or depth buffer.
   */
  flat?: boolean;
}
