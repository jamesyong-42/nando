/**
 * Selected lettering, for the shaders that draw from a distance field: a selected
 * letter goes out of focus, into a soft ghost of itself in the colour CSS gives
 * selected text (base.css). That much is what the page's own text does; a shader adds
 * the going. A letter swells as it loses focus and tightens as it comes back, a little
 * heavier for a moment, as a lens overshoots; a selection spreads through the letters
 * as a wave (picks.ts); and for a few seconds after a change the ghosts drift and
 * breathe like smoke, then come to rest.
 *
 * A letter that is not selected, and is not turning, is left exactly as it was.
 */
import {
  attribute,
  clamp,
  cos,
  float,
  max,
  mix,
  oneMinus,
  sin,
  uniform,
  varying,
  vec2,
} from 'three/tsl';
import { Color, type Node } from 'three/webgpu';
import { TURN } from './picks';

/** Out of focus, a letter's edge is spread this far to either side, in ems… */
const BLUR = 0.068;
/** …more and less by this share, from place to place, while the ghosts are stirred… */
const BREATH = 0.2;
/** …and by this share more half-way through losing focus. No more than the field holds: a tenth of an em. */
const PAST = 0.25;
/** Stirred, a ghost's outline wavers by this much, in ems… */
const WAVER = 0.011;
/** …and each letter floats about its place by this much, in ems. */
const FLOAT = 0.03;
/** A letter swells by this share of its size as it loses focus, and shrinks as it returns. */
const SWELL = 0.07;
/** Coming back into focus it is this much heavier for a moment, in ems on each side. */
const SNAP = 0.012;

/**
 * @param now The time, in seconds, on the clock the letters' turns are timed by.
 * @param em CSS pixels per em.
 * @param anchor The point a letter is moved and scaled about, in CSS pixels.
 */
export function createGhost(now: Node<'float'>, em: Node<'float'>, anchor: Node<'vec2'>) {
  /** The ghost's colour, as the screen's own (encoded) values, and its opacity. */
  const tone = uniform(new Color(0, 0, 0));
  const sheer = uniform(0.2);
  /** How much the ghosts move, 0…1: 1 just after a change, 0 at rest. */
  const stir = uniform(0);

  /** Where this letter turns from, where to (0 sharp, 1 out of focus), and since when. */
  const picked = attribute('picked', 'vec3');
  const share = clamp(now.sub(picked.z).div(TURN), 0, 1);
  // As `turned` in picks.ts: it sets off at once and eases into place.
  const eased = oneMinus(oneMinus(share).pow(3));
  const gone = mix(picked.x, picked.y, eased);
  /** Part-way through a turn: above 0 on the way out of focus, below on the way back. */
  const turn = share.mul(oneMinus(share)).mul(4).mul(picked.y.sub(picked.x));

  // Each letter floats on a path of its own, by where it stands.
  const phase = anchor.x.mul(0.031).add(anchor.y.mul(0.047));
  const float2 = vec2(sin(phase.add(now.mul(2.6))), cos(phase.mul(1.7).sub(now.mul(2.2))))
    .mul(em.mul(FLOAT))
    .mul(gone)
    .mul(stir);

  const amount = varying(gone);
  const turning = varying(turn);
  /**
   * Slow, uneven swells across the lettering, -1…1, about `fine` of them to six ems.
   * Two sets of waves that bend each other, so that no line of them shows.
   */
  const waft = (at: Node<'vec2'>, fine: number, pace: number) => {
    const place = at.div(em).mul(fine);
    const across = place.x.add(sin(place.y.mul(1.3).add(now.mul(pace * 0.7))).mul(1.2));
    const down = place.y.mul(1.1).add(sin(place.x.mul(0.9).sub(now.mul(pace * 0.6))).mul(1.2));
    return sin(across.add(now.mul(pace))).mul(cos(down.sub(now.mul(pace * 0.8))));
  };

  return {
    tone,
    sheer,
    stir,
    /** How much larger the letter is drawn, about its anchor. */
    zoom: float(1).add(turn.mul(SWELL)),
    /** How far it is moved, in CSS pixels. */
    shift: float2,
    /** How far out of focus the letter is, 0…1, for the fragment shader. */
    amount,
    /** How far a letter's edge is spread to either side at a point (CSS pixels), in ems. */
    blur: (at: Node<'vec2'>): Node<'float'> =>
      amount
        .mul(BLUR)
        .mul(float(1).add(stir.mul(BREATH).mul(waft(at, 2.1, 3.1))))
        // Losing focus, a letter goes past its ghost and settles back, as a lens does.
        .mul(float(1).add(max(turning, 0).mul(PAST))),
    /** How far inside the letter's own its outline is drawn there, in ems. */
    inset: (at: Node<'vec2'>): Node<'float'> =>
      amount
        .mul(stir)
        .mul(WAVER)
        .mul(waft(at, 9, 4))
        .sub(max(turning.negate(), 0).mul(SNAP)),
    /** The colour of a letter that is `colour` when sharp. */
    paint: (colour: Node<'vec3'> | Node<'color'>): Node<'vec3'> => mix(colour, tone, amount),
    /** How much of the letter's opacity is left. */
    opacity: mix(1, sheer, amount),
  };
}

export type Ghost = ReturnType<typeof createGhost>;
