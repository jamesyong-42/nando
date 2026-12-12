import type { EffectName } from '../lib/effects';
import { readTune, strengthIn } from './lib/tuning';

let said: string | undefined;
let tune = readTune(said);

/**
 * How strong an effect is on this page: 1 as it was designed (src/lib/effects.ts). Read
 * from the page's root each time it is asked, and worked out again only when what is
 * said there has changed: the editor's sliders change it while the page runs.
 */
export function tuned(name: EffectName): number {
  const now = document.documentElement.dataset.tune;
  if (now !== said) {
    said = now;
    tune = readTune(now);
  }
  return strengthIn(tune, name);
}
