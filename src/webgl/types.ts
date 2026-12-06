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
 * A canvas the stage keeps over one target element, sized to it. It is shown only while
 * the host has `data-webgl-active` (see webgl.css).
 */
export interface Surface {
  readonly element: HTMLElement;
  /** Width / height of the canvas; 0 while the element is not laid out. */
  readonly aspect: number;
  /** Draws into this surface's canvas. */
  render(scene: Scene, camera: Camera): void;
  /** Gives up the drawing buffer until the next render, e.g. while off screen. */
  release(): void;
}

export interface PointerSample {
  /** Position relative to the host's top-left corner, in CSS pixels. */
  x: number;
  y: number;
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
   * One renderer can only do that on WebGPU, so place the scene with `webgpuOnly`.
   */
  surfaces?: boolean;
}
