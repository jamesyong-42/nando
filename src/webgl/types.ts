import type { WebGPURenderer } from 'three/webgpu';

/** What a scene gets from the stage that hosts it (see stage.ts). */
export interface Stage {
  /** The `[data-webgl-scene]` element. The canvas fills it. */
  readonly host: HTMLElement;
  /** Elements matching `data-webgl-targets`, looked up next to the host. */
  readonly targets: readonly HTMLElement[];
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
}
