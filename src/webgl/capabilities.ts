/** `?webgl=on` forces scenes on (ignoring preferences), `?webgl=off` turns them off. */
export type Override = 'on' | 'off' | undefined;

export interface Environment {
  override: Override;
  /**
   * Use the WebGL 2 backend even where WebGPU is available: asked for with `?webgl=2`,
   * and on touch screens, where WebGL 2 is what every phone in use draws alike.
   */
  forceWebGL: boolean;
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

/** Reads the current browser environment. */
export function readEnvironment(): Environment {
  const parameter = new URLSearchParams(location.search).get('webgl');
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  const finePointer = matchMedia('(pointer: fine) and (hover: hover)').matches;
  return {
    override: parameter === 'on' || parameter === 'off' ? parameter : undefined,
    forceWebGL: parameter === '2' || !finePointer,
    reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
    forcedColors: matchMedia('(forced-colors: active)').matches,
    saveData: connection?.saveData === true,
    finePointer,
    gpu: 'gpu' in navigator || typeof WebGL2RenderingContext !== 'undefined',
  };
}
