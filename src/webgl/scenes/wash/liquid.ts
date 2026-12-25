/**
 * How the lettering of the heading behaves in the wash: a liquid that sets into type.
 * What it does at a place depends on how deep that place lies behind the ink's front,
 * never on the clock, so it follows the scroll there and back; and deep in, it is the
 * plain letters, to the pixel, which is what the next page opens with.
 */
import { clamp, cos, exp, float, Loop, max, mix, oneMinus, sin, smoothstep, vec2 } from 'three/tsl';
import type { Node } from 'three/webgpu';
import type { LetterLook } from './looks';
import { noise } from './noise';
import { BLURS, type Pool } from './pool';

/** A blurred edge passes from nothing to all over this many of its deviations. */
const SLOPE = 2.5;

export interface Wetting {
  /** The place on the letters as they were read, and in the window. CSS pixels. */
  place: Node<'vec2'>;
  at: Node<'vec2'>;
  /** From a move in the window to the same move on the letters as they were read. */
  across: (move: Node<'vec2'>) => Node<'vec2'>;
  /** The font size, in CSS pixels. */
  em: Node<'float'>;
  /** How far the letters have set here: 0 all liquid, 1 type. */
  set: Node<'float'>;
  /** Seconds that have passed. */
  flow: Node<'float'>;
}
/** What the letters are at a place. */
export interface Lettering {
  /** The distance to their edge, in ems, positive inside. */
  inside: Node<'float'>;
  /** How much of that is the plain letters': 1 where they have set. */
  plain: Node<'float'>;
}

/** Turns "how much is letter around here" into a distance to the level `level`, in ems. */
const levelled = (around: Node<'float'>, level: Node<'float'>, reach: number) =>
  around.sub(level).mul(reach * SLOPE);

/**
 * Well: the blue wells up. Beads first, where strokes meet, then swelling until they run
 * together, fat and round, then drawn tight into letters.
 */
function well(pool: Pool, { place, at, em, set }: Wetting): Lettering {
  const uneven = noise(at.div(em.mul(0.62)));
  const come = clamp(set.mul(1.24).sub(0.12).add(uneven.mul(0.3)), 0, 1);
  const around = pool.around(place);
  const beads = levelled(
    around.x,
    mix(float(0.7), float(0.21), smoothstep(0, 0.46, come)),
    BLURS.little,
  );
  const puddles = levelled(
    around.y,
    mix(float(0.6), float(0.27), smoothstep(0.04, 0.4, come)),
    BLURS.lots,
  );
  const tight = smoothstep(0.4, 1, come);
  return {
    inside: mix(max(beads, puddles), pool.outline(place).sharp, tight),
    plain: smoothstep(0.8, 1, come),
  };
}

/**
 * The currents that stir the ink: each goes back and forth across its own direction
 * (radians), this many ems from crest to crest, this strong. Together they turn in
 * eddies of all sizes. None is a multiple of another, so nothing repeats in a window.
 */
const CURRENTS = [
  { towards: 0.35, length: 1.9, strength: 1 },
  { towards: 1.72, length: 1.43, strength: 0.95 },
  { towards: 2.61, length: 1.07, strength: 0.8 },
  { towards: 0.98, length: 0.71, strength: 0.55 },
  { towards: 2.13, length: 0.47, strength: 0.34 },
] as const;
/** A place is followed back through the currents in this many steps… */
const STEPS = 9;
/** …at the front, this far in all, in ems. */
const STIRRED = 1.15;

/**
 * Stir: the letters are ink stirred into ink, as in marbled paper, and come unstirred.
 * Each place is followed back along the currents to where its ink came from: the letters
 * are drawn out into swirls and threads, and nothing of them is lost or added.
 */
function stir(pool: Pool, { place, at, across, em, set, flow }: Wetting): Lettering {
  const loose = oneMinus(set);
  const far = loose.mul(loose).mul(STIRRED);
  const start = at.div(em);
  const here = start.toVar();
  Loop(STEPS, () => {
    let drawn: Node<'vec2'> = vec2(0, 0);
    for (const [index, { towards, length, strength }] of CURRENTS.entries()) {
      const [x, y] = [Math.cos(towards), Math.sin(towards)];
      const pace = (2 * Math.PI) / length;
      const phase = here.x
        .mul(x * pace)
        .add(here.y.mul(y * pace))
        .add(index * 2.4)
        .add(flow.mul(0.12 + index * 0.05));
      // Across the way it changes in: so ink is moved about, never pressed together.
      drawn = drawn.add(vec2(-y, x).mul(cos(phase).mul(strength)));
    }
    here.addAssign(drawn.mul(far.div(STEPS)));
  });
  const from = place.add(across(here.sub(start).mul(em)));
  const round = levelled(pool.around(from).x, float(0.36), BLURS.little);
  const tight = smoothstep(0.3, 0.85, set);
  return { inside: mix(round, pool.outline(from).sharp, tight), plain: smoothstep(0.85, 1, set) };
}

/** Ripple: the letters lie under the surface, which rolls as the front goes by. */
function ripple(pool: Pool, { place, at, across, em, set, flow }: Wetting): Lettering {
  const loose = oneMinus(set).mul(oneMinus(set));
  const roll = noise(at.div(em.mul(0.9)).add(vec2(0, flow.mul(0.25))));
  const wave = sin(at.y.div(em.mul(0.055)).add(roll.mul(9)).add(flow.mul(3)));
  const slow = noise(at.div(em.mul(0.3)).sub(vec2(0, flow.mul(0.4))));
  const move = vec2(wave.mul(0.05).add(slow.mul(0.32)), slow.mul(0.12).add(roll.mul(0.18)))
    .mul(loose)
    .mul(em);
  const from = place.add(across(move));
  const round = levelled(pool.around(from).x, float(0.33), BLURS.little);
  const tight = smoothstep(0.25, 0.9, set);
  return { inside: mix(round, pool.outline(from).sharp, tight), plain: smoothstep(0.75, 1, set) };
}

/** Plain: a hairline at the front that thickens into the letter. */
function plain(pool: Pool, stem: number, { place, set }: Wetting): Lettering {
  const inset = oneMinus(set).mul(stem * 0.4);
  const { sharp, soft } = pool.outline(place);
  return {
    inside: mix(sharp, soft, smoothstep(0, 0.012, inset)).sub(inset),
    plain: float(1),
  };
}

/** What the letters are at a place in the ink. */
export function letteringAt(
  look: LetterLook,
  pool: Pool,
  stem: number,
  wetting: Wetting,
): Lettering {
  switch (look) {
    case 'well':
      return well(pool, wetting);
    case 'ripple':
      return ripple(pool, wetting);
    case 'stir':
      return stir(pool, wetting);
    case 'plain':
      return plain(pool, stem, wetting);
  }
}

/**
 * Dissolving: the letters lose their set, and what is left of them thins away. By this
 * much all round, in ems, when they have gone: more than the thickest of them has…
 */
const THINNED = 0.055;
/** …in some places before others, by this share of the whole, over patches this many ems wide. */
const PATCHY = { share: 0.55, wide: 0.34 };
/**
 * How much is gone from around a dissolving letter at a place on it, in ems.
 *
 * @param gone How far the letters have dissolved: 0 not at all, 1 altogether.
 */
export function thinnedAt(place: Node<'vec2'>, em: Node<'float'>, gone: Node<'float'>) {
  const patch = clamp(
    noise(place.div(em.mul(PATCHY.wide)))
      .mul(0.7)
      .add(0.5),
    0,
    1,
  );
  const here = clamp(gone.mul(1 + PATCHY.share).sub(patch.mul(PATCHY.share)), 0, 1);
  return here.mul(THINNED);
}

/** How dark the pigment collects along a wet letter's edge (0…1), and over how many ems. */
const RIM = { dark: 0.55, over: 0.02 };
/** How much of the darker tone a wet letter shows at a depth inside it, in ems. */
export const rimOf = (inside: Node<'float'>, dry: Node<'float'>) =>
  exp(max(inside, 0).div(-RIM.over)).mul(RIM.dark).mul(oneMinus(dry));
