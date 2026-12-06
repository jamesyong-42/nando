/** `?webgl=on` forces scenes on (ignoring preferences), `?webgl=off` turns them off. */
export type Override = 'on' | 'off' | undefined;

export interface Environment {
  override: Override;
  reducedMotion: boolean;
  forcedColors: boolean;
  saveData: boolean;
  finePointer: boolean;
  /** WebGPU or WebGL 2 is exposed by the browser (it may still fail to initialise). */
  gpu: boolean;
}

export interface Requirements {
  /** The scene only makes sense with a mouse or trackpad. */
  finePointer?: boolean | undefined;
}

export type Decision = { run: true } | { run: false; reason: string };

/** Decides whether a WebGL scene should replace its HTML version. Pure, so it is unit tested. */
export function decide(environment: Environment, requirements: Requirements = {}): Decision {
  if (environment.override === 'off') return { run: false, reason: 'disabled with ?webgl=off' };
  if (!environment.gpu) return { run: false, reason: 'no WebGPU or WebGL 2' };
  if (environment.override === 'on') return { run: true };
  if (environment.reducedMotion) return { run: false, reason: 'prefers-reduced-motion' };
  if (environment.forcedColors) return { run: false, reason: 'forced-colors' };
  if (environment.saveData) return { run: false, reason: 'save-data' };
  if (requirements.finePointer && !environment.finePointer) {
    return { run: false, reason: 'needs a mouse or trackpad' };
  }
  return { run: true };
}

/**
 * Whether WebGPU can really be used: the API exists and the browser finds a graphics
 * adapter for it. Scenes that draw into several canvases need this (see stage.ts).
 */
export async function hasWebGPU(): Promise<boolean> {
  if (!('gpu' in navigator)) return false;
  try {
    return (await navigator.gpu.requestAdapter()) !== null;
  } catch {
    return false;
  }
}

/** Reads the current browser environment. */
export function readEnvironment(): Environment {
  const parameter = new URLSearchParams(location.search).get('webgl');
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  return {
    override: parameter === 'on' || parameter === 'off' ? parameter : undefined,
    reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
    forcedColors: matchMedia('(forced-colors: active)').matches,
    saveData: connection?.saveData === true,
    finePointer: matchMedia('(pointer: fine) and (hover: hover)').matches,
    gpu: 'gpu' in navigator || typeof WebGL2RenderingContext !== 'undefined',
  };
}
