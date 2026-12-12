import type { EffectName } from '../../lib/effects';

/**
 * What a page's root says of the effects' strengths (`data-tune`, src/lib/effects.ts),
 * read: the ones it names. Anything that is not such a list is none.
 */
export function readTune(text: string | undefined): Partial<Record<string, unknown>> {
  if (!text) return {};
  try {
    const value: unknown = JSON.parse(text);
    return typeof value === 'object' && value !== null && !Array.isArray(value) ? value : {};
  } catch {
    return {};
  }
}

/** How strong an effect is by such a list: 1, as designed, unless it says otherwise. */
export function strengthIn(tune: Partial<Record<string, unknown>>, name: EffectName): number {
  const value = tune[name];
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : 1;
}
