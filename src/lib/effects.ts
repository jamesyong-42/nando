/**
 * How strong the site's effects are: src/data/effects.json, changed with the sliders of
 * the editor's preview (README, "The editor"). Each is a share of what the effect was
 * designed with: 1 leaves it as it is, 0 turns it off, 2 doubles it.
 *
 * A page says the ones that are not 1 on its root (`data-tune`, and a custom property
 * for what only CSS does), and the scripts and scenes read them there as they run
 * (src/scripts/tuning.ts): so the editor can change them on a page that is open.
 *
 * No script of the site imports this file, only its types: the words below are for the
 * editor.
 */

export interface Effect {
  label: string;
  /** What moving the slider does, for the person at it. */
  hint: string;
  /** The least and the most it can be. */
  min: number;
  max: number;
  /** A custom property on the root, for an effect that CSS alone makes. */
  property?: string;
}

export const EFFECTS = {
  drift: {
    label: 'Picture drift',
    hint: 'How fast a gallery card’s picture moves inside its frame as the page scrolls, and how much larger than the frame it is for that.',
    min: 0,
    max: 1.5,
  },
  flex: {
    label: 'Flex with the scroll',
    hint: 'How far pictures bend, and their colours part, with the speed of the scroll.',
    min: 0,
    max: 3,
  },
  pull: {
    label: 'Elastic pull',
    hint: 'How far the pointer drags a picture, a heading or a link’s letters along with it.',
    min: 0,
    max: 2,
  },
  bounce: {
    label: 'Bounce',
    hint: 'How far things swing back and past when they are let go: pictures, tilted cards, the flex after a scroll. At 0 they come to rest without swinging.',
    min: 0,
    max: 2.5,
  },
  tilt: {
    label: 'Tilt',
    hint: 'How far a card leans away under the pointer.',
    min: 0,
    max: 2.5,
  },
  sway: {
    label: 'Sway on phones',
    hint: 'How far pictures and texts shift against each other as a phone is tilted.',
    min: 0,
    max: 2.5,
  },
  swell: {
    label: 'Lettering swell',
    hint: 'How much larger text and links are drawn under the pointer.',
    min: 0,
    max: 2,
  },
  marquee: {
    label: 'Awards speed',
    hint: 'How fast the line of awards under a case study’s heading goes by.',
    min: 0.25,
    max: 3,
    property: '--tune-marquee',
  },
} as const satisfies Record<string, Effect>;

export type EffectName = keyof typeof EFFECTS;
export type Effects = Record<EffectName, number>;

export const EFFECT_NAMES = Object.keys(EFFECTS) as EffectName[];

/** Every effect as it was designed. */
export function designed(): Effects {
  return Object.fromEntries(EFFECT_NAMES.map((name) => [name, 1])) as Effects;
}

/** A strength inside what its effect allows. */
export function within(name: EffectName, value: number): number {
  const { min, max } = EFFECTS[name];
  return Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : 1;
}

/**
 * What a page's root says of the effects: `data-tune`, the ones that are not 1 as JSON
 * (nothing at all if none is), and the custom properties of those CSS makes. A property
 * with no value is one to take away.
 */
export function tuneOf(effects: Partial<Effects>): {
  attribute: string | undefined;
  properties: Record<string, string | undefined>;
} {
  const changed: Partial<Effects> = {};
  const properties: Record<string, string | undefined> = {};
  for (const name of EFFECT_NAMES) {
    const value = effects[name] ?? 1;
    const effect: Effect = EFFECTS[name];
    if (value !== 1) changed[name] = value;
    if (effect.property) properties[effect.property] = value === 1 ? undefined : String(value);
  }
  return {
    attribute: Object.keys(changed).length ? JSON.stringify(changed) : undefined,
    properties,
  };
}
