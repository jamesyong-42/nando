/**
 * The sway: how a phone is held moves what the page shows (src/scripts/sway.ts). Things
 * lie at different depths, and shift against each other as the phone is tilted. Pure.
 */

export const SWAY = {
  /** The tilt, in degrees off how the phone is held, that shifts things as far as they go. */
  full: 16,
  /** How the phone is held is learnt anew within about this long, in seconds. */
  settles: 3,
  /** A tilt changed by less than this (a share of the full one) is the hand's trembling. */
  calm: 0.012,
  /** A reading this far from the last, in degrees, is a phone turned over, not tilted. */
  jump: 40,
  /** How much larger than its frame a picture is, to move in it, … */
  zoom: 0.05,
  /** …and how far it moves in it, as a share of the frame: always less than the zoom covers. */
  depth: 0.022,
} as const;

export interface Tilted {
  /** To the right, and towards the visitor's feet: −1…1. */
  x: number;
  y: number;
}

/** The two angles of a reading, as the screen is turned: across it, and down it. */
export function acrossAndDown(beta: number, gamma: number, turned: number): Tilted {
  switch (((turned % 360) + 360) % 360) {
    case 90:
      return { x: beta, y: -gamma };
    case 180:
      return { x: -gamma, y: -beta };
    case 270:
      return { x: -beta, y: gamma };
    default:
      return { x: gamma, y: beta };
  }
}

const clamp = (value: number) => Math.max(-1, Math.min(1, value));

/**
 * What the readings of a phone's tilt come to. Whatever way it is held is level: the
 * tilt counts from there, and a phone held another way for a while is level again.
 */
export class Level {
  private level: Tilted | undefined;
  private last: Tilted | undefined;
  private said: Tilted = { x: 0, y: 0 };

  /** @param seconds Since the reading before. */
  read(at: Tilted, seconds: number): Tilted {
    const { last } = this;
    this.last = at;
    if (!this.level || !last || Math.hypot(at.x - last.x, at.y - last.y) > SWAY.jump) {
      this.level = { ...at };
    }
    const { level } = this;
    const learnt = 1 - Math.exp(-Math.max(0, Math.min(1, seconds)) / SWAY.settles);
    level.x += (at.x - level.x) * learnt;
    level.y += (at.y - level.y) * learnt;
    const now = {
      x: clamp((at.x - level.x) / SWAY.full),
      y: clamp((at.y - level.y) / SWAY.full),
    };
    if (Math.hypot(now.x - this.said.x, now.y - this.said.y) >= SWAY.calm) this.said = now;
    return this.said;
  }
}

/**
 * What a card's picture does in its frame, in the properties the pointer's tilt uses
 * (lib/tilt.ts), without the lean: so the scene that redraws the cards follows it too.
 *
 * @param arrived How far the sway has come in, 0…1: the picture grows with it.
 */
export function pictureSway({ x, y }: Tilted, arrived: number, strength = 1) {
  const shift = (amount: number) =>
    `${(clamp(amount * strength) * arrived * SWAY.depth * 100).toFixed(3)}%`;
  return {
    '--tilt-rx': '0deg',
    '--tilt-ry': '0deg',
    '--tilt-distance': '1000px',
    '--tilt-shift-x': shift(x),
    '--tilt-shift-y': shift(y),
    '--tilt-zoom': (1 + arrived * SWAY.zoom).toFixed(4),
  };
}
