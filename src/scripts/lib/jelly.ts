import { magnification, spread } from '../../webgl/scenes/text/loupe';

/**
 * What HTML lettering does around the pointer, letter by letter: what the scenes do to
 * the lettering they draw (src/webgl/scenes/text and titles), with the same sums and the
 * same numbers, for text too small for a scene. Under the pointer the letters grow and
 * put on weight, and their neighbours move aside (the loupe); the letters near it are
 * pulled along with it and swing back and past, like jelly (the drag).
 *
 * Lengths are in CSS pixels. Pure, so it can be tested; src/scripts/jelly.ts applies it.
 */

/** How far around the pointer the letters change, in ems: the text scene's `REACH`. */
export const REACH = 3;
/** The share of that reach within which the letters have all their new weight (`CORE`). */
const CORE = 0.3;
/** How much weight the letters put on, in ems on each side (`BOLD`). */
export const BOLD = 0.013;
/** The side of the square the drag takes its measures from, in ems (the titles' `DRAG_SIDE`). */
export const DRAG_SIDE = 3;

export interface Point {
  x: number;
  y: number;
}

/** Where the letters change, and how far (0…1) the change has come. */
export interface Lens extends Point {
  reach: number;
  strength: number;
}

/** Where the lettering is held, how far it is pulled there, and how far around. */
export interface Grip extends Point {
  pullX: number;
  pullY: number;
  hold: number;
}

/**
 * How a letter is drawn: a matrix about its own middle (`a`…`d`, as CSS has them), how
 * far it is moved, and how much weight it has put on (0…1).
 */
export interface Pose {
  a: number;
  b: number;
  c: number;
  d: number;
  x: number;
  y: number;
  weight: number;
}

const smoothstep = (from: number, to: number, value: number) => {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/**
 * A letter whose middle rests at `at`, under a lens and in a grip.
 *
 * The lens moves it away from its own middle and draws it larger, as the text scene's
 * loupe does. The grip pulls it along, less the further off it lies, and shears and
 * stretches it by as much as the pull differs from one side of it to the other: a
 * scene bends each letter's outline that way, and a letter in HTML can only be drawn
 * through a matrix.
 */
export function letterPose(at: Point, lens: Lens, grip: Grip): Pose {
  const awayX = at.x - lens.x;
  const awayY = at.y - lens.y;
  const distance = Math.hypot(awayX, awayY);
  const out = spread(distance, lens.reach, lens.strength) - 1;
  const size = magnification(distance, lens.reach, lens.strength);
  const weight =
    lens.reach > 0
      ? (1 - smoothstep(lens.reach * CORE, lens.reach, distance)) * Math.max(0, lens.strength)
      : 0;

  // The pull falls away from where the lettering is held, as in the titles' shader.
  const fromX = at.x - grip.x;
  const fromY = at.y - grip.y;
  const held = grip.hold > 0 ? Math.exp(-(fromX * fromX + fromY * fromY) / grip.hold ** 2) : 0;
  // How fast it falls away, across and down: what bends the letter.
  const slopeX = grip.hold > 0 ? ((-2 * fromX) / grip.hold ** 2) * held : 0;
  const slopeY = grip.hold > 0 ? ((-2 * fromY) / grip.hold ** 2) * held : 0;

  return {
    a: size * (1 + grip.pullX * slopeX),
    b: size * grip.pullY * slopeX,
    c: size * grip.pullX * slopeY,
    d: size * (1 + grip.pullY * slopeY),
    x: awayX * out + grip.pullX * held,
    y: awayY * out + grip.pullY * held,
    weight,
  };
}

/** Whether a pose is that of a letter left alone. */
export function atRest(pose: Pose): boolean {
  const near = (value: number, to: number) => Math.abs(value - to) < 0.0005;
  return (
    near(pose.a, 1) &&
    near(pose.d, 1) &&
    near(pose.b, 0) &&
    near(pose.c, 0) &&
    Math.abs(pose.x) < 0.01 &&
    Math.abs(pose.y) < 0.01 &&
    pose.weight < 0.002
  );
}
