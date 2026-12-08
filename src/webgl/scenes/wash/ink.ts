/**
 * Ink soaking into paper, for the wash: what turns the plain edge of a layer into a
 * front that has crept through the paper, and how such a wash is painted.
 *
 * The paper is noise that stays where it is in the window. Added to a point's depth
 * behind an edge, it lets the ink arrive early in some places and late in others: in
 * broad lobes, and in billows on those, round where they run ahead and creased where
 * they fall behind. The pattern is bent out of line, so the front curls, leaves islands
 * ahead of it and gaps behind. As the edge moves on, the front creeps through that
 * fixed pattern, as ink does.
 *
 * Three layers are painted, as in every look of the wash. Here they are what ink is
 * made of: the water that runs ahead (a pale margin), thin ink, and the pigment
 * itself, which is darkest in a line along its edge and in the creases behind it,
 * where it collects as it dries. Deep inside, the ink is one even colour: the picture
 * the next page opens with.
 */
import {
  clamp,
  exp,
  float,
  floor,
  length,
  max,
  min,
  mix,
  oneMinus,
  smoothstep,
  step,
  vec2,
} from 'three/tsl';
import type { Node } from 'three/webgpu';
import { noise, scatter } from './noise';

/**
 * The paper's pattern is this many CSS pixels across. Everything in it is a share of
 * that, so one number makes the ink's shapes larger or smaller.
 */
const SCALE = 330;
/** The front runs ahead or falls behind by up to about this many CSS pixels, by the pattern. */
const REACH = 170;
/** The pattern is bent out of line by this share of its size: what makes the front curl. */
const WARP = 0.85;
/** It drifts, in sizes a second: the front seeps a little even when nothing moves it. */
const DRIFT = 0.02;
/**
 * What the pattern is made of, as shares of REACH: broad lobes, and three sizes of
 * billow on them (`fine` times smaller than the pattern). A billow is round where it
 * runs ahead and creased where it falls behind, as ink is where it spreads.
 */
const LOBES = 1;
const BILLOWS = [
  { by: 0.9, fine: 2.3 },
  { by: 0.42, fine: 5.3 },
  { by: 0.17, fine: 12 },
] as const;
/** Noise almost never goes beyond this, and a billow lies this far above nothing on average. */
const MOST = 0.65;
const MEAN = 0.24;
/** The paper's tooth: grain a pixel or two across, which roughens what is soft. */
const TOOTH = { by: 2, over: 1.7 };
const billows = BILLOWS.reduce((sum, { by }) => sum + by, 0);
/** How far ahead of a plain edge the front may run, and how far behind it may fall. */
const RUNS = REACH * (LOBES * MOST + billows * (MOST - MEAN)) + TOOTH.by;
const FALLS = REACH * (LOBES * MOST + billows * MEAN) + TOOTH.by;

/** The water ahead of the ink: its margin comes in over these depths, to this opacity. */
const WATER = { from: -10, to: 26, amount: 0.17 };
/** Thin ink: the same, and how much darker its edge dries (0…1), over how many pixels. */
const THIN = { from: -4, to: 18, amount: 0.46, line: 0.6, over: 7 };
/**
 * The pigment's edge, in CSS pixels to either side: crisp where the paper is dry, soft
 * where it is wet.
 */
const EDGE = { dry: 1, wet: 11 };
/** Its fresh edge lets this much of the page through, and none this deep in. */
const SHEER = { amount: 0.16, over: 110 };
/** The line of pigment along the edge: how dark (0…1) and over how many pixels it fades. */
const LINE = { dark: 0.95, over: 7 };
/** Pigment also collects in the creases between billows: this dark, in lines this fine. */
const VEINS = { dark: 0.32, over: 0.03 };
/** Behind the edge the pigment lies unevenly by this much, until it has settled this deep in. */
const MOTTLE = 0.2;
const SETTLED = 230;
/** The paper's tooth takes this much of the water and the thin ink away. */
const GRANULE = 0.3;
/**
 * Spatter ahead of the front: one speck at most in each square this size, in this share
 * of them. A speck swells as the front comes within `ahead` pixels of it, by `rate`
 * pixels of radius for each pixel it comes closer, to between `least` and `most`.
 */
const SPATTER = { cell: 120, share: 0.45, least: 1.4, most: 7, ahead: 120, rate: 0.1 };

/** Ahead of a layer's plain edge by this many CSS pixels, there may be ink… */
export const INK_AHEAD = Math.ceil(
  Math.max(RUNS - WATER.from, SPATTER.ahead + REACH * LOBES * MOST) + EDGE.wet,
);
/** …this far behind it there is ink everywhere, if not yet evenly… */
export const INK_COVERS = Math.ceil(FALLS + EDGE.wet);
/** …and only this far behind it is the ink sure to be one even colour. */
export const INK_BEHIND = Math.ceil(FALLS + SETTLED);

/** One coat of the wash: a colour, and how much of what lies under it it hides. */
export interface Coat {
  tone: Node<'vec3'>;
  amount: Node<'float'>;
}

/**
 * @param colour The ink's colour, and…
 * @param dense …the colour of a place where much of its pigment has collected.
 * @param flow Seconds that have passed, for the fibres' drift.
 */
export function createInk(colour: Node<'vec3'>, dense: Node<'vec3'>, flow: Node<'float'>) {
  /** What the paper is like at a place in the window (CSS pixels). */
  function paperAt(place: Node<'vec2'>, still: Node<'float'>) {
    const at = place.div(SCALE);
    const drift = vec2(0, flow.mul(DRIFT));
    const warp = vec2(noise(at.add(drift)), noise(at.add(vec2(37, 11)).sub(drift)));
    const bent = at.add(warp.mul(WARP));
    const [large, middle, small] = BILLOWS.map(({ by, fine }, index) => {
      const fold = noise(bent.mul(fine).add(vec2(5 + index * 13, 23 - index * 7))).abs();
      return {
        fold,
        lift: fold
          .sub(MEAN)
          .mul(by * REACH)
          .mul(still),
      };
    });
    const lobes = noise(bent.mul(0.8).add(vec2(11, 4)))
      .mul(LOBES * REACH)
      .mul(still);
    const none = { fold: float(1), lift: float(0) };
    return {
      lobes,
      large: large ?? none,
      middle: middle ?? none,
      small: small ?? none,
      /** How wet the paper is here, 0…1: its edges are soft where it is. */
      wet: smoothstep(-0.1, 0.45, warp.y),
      /** -1…1. */
      tooth: noise(place.div(TOOTH.over)),
    };
  }
  type Paper = ReturnType<typeof paperAt>;

  /** The speck of spatter nearest a place: how deep the place lies in it. */
  function speckAt(place: Node<'vec2'>, near: Node<'float'>): Node<'float'> {
    const cell = floor(place.div(SPATTER.cell));
    const where = scatter(cell);
    const kind = scatter(cell.add(vec2(71, 19)));
    const absent = step(SPATTER.share, scatter(cell.add(vec2(13, 57))).x);
    const centre = cell.add(where.mul(0.6).add(0.2)).mul(SPATTER.cell);
    const full = kind.x
      .mul(kind.x)
      .mul(SPATTER.most - SPATTER.least)
      .add(SPATTER.least);
    const lead = kind.y.mul(SPATTER.ahead - 30).add(30);
    const radius = min(
      full,
      near
        .add(lead)
        .mul(SPATTER.rate)
        .sub(EDGE.dry * 2),
    );
    return radius.sub(length(place.sub(centre))).sub(absent.mul(1000));
  }

  /** How soft the pigment's edge is at a place, in CSS pixels to either side. */
  const softness = (paper: Paper) => mix(EDGE.dry, EDGE.wet, paper.wet);
  /** How deep a place lies in the pigment, given its depth behind the body's plain edge. */
  function pigment(place: Node<'vec2'>, depth: Node<'float'>, paper: Paper): Node<'float'> {
    const front = depth
      .add(paper.lobes)
      .add(paper.large.lift)
      .add(paper.middle.lift)
      .add(paper.small.lift)
      // A soft edge is a grainy one: the tooth shows in it.
      .add(paper.tooth.mul(softness(paper)).mul(0.7));
    return max(front, speckAt(place, depth.add(paper.lobes)));
  }
  /** How much of a pixel the pigment covers at that depth. */
  const covers = (depth: Node<'float'>, paper: Paper) => {
    const soft = softness(paper);
    return smoothstep(soft.negate(), soft, depth);
  };

  return {
    /**
     * What is drawn on the wash at a place, given its depth behind the body's plain
     * edge: how deep it lies in the pigment, and how much of it the pigment covers.
     *
     * @param still How much of the paper's pattern counts here, 0…1: where it is 0 the
     *   front is the plain edge.
     */
    under(place: Node<'vec2'>, depth: Node<'float'>, still: Node<'float'>) {
      const paper = paperAt(place, still);
      const deep = pigment(place, depth, paper);
      return { depth: deep, cover: covers(deep, paper) };
    },

    /**
     * The coats to paint at a place, back to front, given its depth behind the plain
     * edge of each layer: the first film, the second, and the body.
     */
    coats(
      place: Node<'vec2'>,
      first: Node<'float'>,
      second: Node<'float'>,
      body: Node<'float'>,
      still: Node<'float'>,
    ): Coat[] {
      const paper = paperAt(place, still);
      const grit = paper.tooth.mul(0.5).add(0.5);
      // Water finds its way more evenly than pigment: it follows the larger shapes only.
      const water = first.add(paper.lobes).add(paper.large.lift);
      const thin = second.add(paper.lobes).add(paper.large.lift).add(paper.middle.lift.mul(0.6));
      const deep = pigment(place, body, paper);

      const settling = oneMinus(smoothstep(SETTLED * 0.2, SETTLED, deep));
      const line = exp(max(deep, 0).div(-LINE.over)).mul(LINE.dark);
      const veins = exp(min(paper.large.fold, paper.middle.fold.mul(1.6)).div(-VEINS.over)).mul(
        VEINS.dark,
      );
      const mottle = paper.middle.fold.add(paper.small.fold).mul(MOTTLE / MOST / 2);
      const collected = clamp(line.add(veins.add(mottle).mul(settling)), 0, 1);

      return [
        {
          tone: colour,
          amount: smoothstep(WATER.from, WATER.to, water)
            .mul(WATER.amount)
            .mul(oneMinus(grit.mul(GRANULE))),
        },
        {
          tone: mix(colour, dense, exp(max(thin, 0).div(-THIN.over)).mul(THIN.line)),
          amount: smoothstep(THIN.from, THIN.to, thin)
            .mul(THIN.amount)
            .mul(oneMinus(grit.mul(GRANULE * 0.6))),
        },
        {
          tone: mix(colour, dense, collected),
          amount: covers(deep, paper).mul(
            oneMinus(oneMinus(smoothstep(0, SHEER.over, deep)).mul(SHEER.amount)),
          ),
        },
      ];
    },
  };
}
