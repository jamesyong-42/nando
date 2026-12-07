/**
 * Which letters of a piece of lettering are selected, and how far each has gone out of
 * focus for it. A letter turns in its own time, a little after the ones nearer to where
 * the change began, so a selection spreads as a wave. Pure, so it can be tested; the
 * shader works each letter's state out from the same three numbers (ghost.ts).
 */

/** How long a letter takes to go out of focus, or to come back, in seconds. */
export const TURN = 0.26;
/**
 * The wave: a letter starts to turn this long after one where the change began, for
 * each em it is away from it, and never later than `most` seconds.
 */
export const WAVE = { perEm: 0.014, most: 0.12 };
/** A change stirs the letters that are out of focus; they come to rest in this many seconds. */
export const CALM = 3;

/** The start time of a turn that was over long ago. */
const LONG_AGO = -1e6;
/** Numbers for each letter: where it turns from, where to (0 sharp, 1 out of focus), and when. */
const EACH = 3;
/** A letter has four corners, and each carries the letter's numbers. */
const CORNERS = 4;

/**
 * How far out of focus a letter is at `now`, having started from `from` towards `to` at
 * `since`. It sets off at once and eases into place.
 */
export function turned(from: number, to: number, since: number, now: number): number {
  const left = 1 - Math.min(1, Math.max(0, (now - since) / TURN));
  return from + (to - from) * (1 - left * left * left);
}

/** How long after a change a letter `distance` away from where it began starts to turn. */
export function waveDelay(distance: number, em: number): number {
  return em > 0 ? Math.min(WAVE.most, (distance / em) * WAVE.perEm) : 0;
}

/** How much the letters that are out of focus move, 0…1, this long after the last change. */
export function stirred(since: number): number {
  const left = Math.min(1, Math.max(0, 1 - since / CALM));
  return left * left * (3 - 2 * left);
}

export class Picks {
  /** For each corner of each letter: from, to and since. What the shader reads. */
  readonly values: Float32Array;
  /** How many letters are selected. */
  private held = 0;
  /** When the last turn that was started is over. */
  private settled = LONG_AGO;

  constructor(readonly count: number) {
    this.values = new Float32Array(count * CORNERS * EACH);
    for (let index = 2; index < this.values.length; index += EACH) this.values[index] = LONG_AGO;
  }

  /**
   * Selects the letters `chosen` marks and no others.
   *
   * @param chosen For each letter, whether it is selected (anything but 0).
   * @param delay How long after `now` a letter starts to turn; undefined for at once,
   *   with nothing to see of the turn.
   * @returns Whether any letter changed.
   */
  aim(chosen: ArrayLike<number>, now: number, delay?: (letter: number) => number): boolean {
    let changed = false;
    for (let letter = 0; letter < this.count; letter++) {
      const first = letter * CORNERS * EACH;
      const to = chosen[letter] ? 1 : 0;
      const was = this.values[first + 1] ?? 0;
      if (to === was) continue;
      changed = true;
      this.held += to - was;
      const from = delay
        ? turned(this.values[first] ?? 0, was, this.values[first + 2] ?? LONG_AGO, now)
        : to;
      const since = delay ? now + delay(letter) : LONG_AGO;
      for (let corner = 0; corner < CORNERS; corner++) {
        this.values.set([from, to, since], first + corner * EACH);
      }
      this.settled = Math.max(this.settled, since + TURN);
    }
    return changed;
  }

  /** Whether any letter is out of focus at `now`, or on its way there or back. */
  some(now: number): boolean {
    return this.held > 0 || this.turning(now);
  }

  /** Whether any letter is part-way through a turn at `now`. */
  turning(now: number): boolean {
    return now < this.settled;
  }
}
