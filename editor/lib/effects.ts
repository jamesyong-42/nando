/**
 * The strengths of the site's effects (src/lib/effects.ts, src/data/effects.json), as
 * the sliders of the editor's preview hold them.
 */
import {
  designed,
  EFFECT_NAMES,
  EFFECTS,
  within,
  type EffectName,
  type Effects,
} from '../../src/lib/effects.ts';

/** A slider's steps, in hundredths of the strength an effect was designed with. */
export const STEP = 5;

/** What the data file holds, as strengths: whatever it does not say is as designed. */
export function effectsFrom(value: unknown): Effects {
  const effects = designed();
  if (typeof value !== 'object' || value === null) return effects;
  const held = value as Record<string, unknown>;
  for (const name of EFFECT_NAMES) {
    const strength = held[name];
    if (typeof strength === 'number') effects[name] = within(name, strength);
  }
  return effects;
}

/** A strength as a slider holds it: whole hundredths. */
export function percent(strength: number): number {
  return Math.round(strength * 100);
}

/** The strength a slider at `value` stands for, inside what its effect allows. */
export function fromPercent(name: EffectName, value: number): number {
  return within(name, Math.round(value) / 100);
}

/** A slider's ends, in hundredths. */
export function range(name: EffectName): { min: number; max: number } {
  return { min: percent(EFFECTS[name].min), max: percent(EFFECTS[name].max) };
}

/** Whether every effect is as it was designed. */
export function asDesigned(effects: Effects): boolean {
  return EFFECT_NAMES.every((name) => effects[name] === 1);
}
