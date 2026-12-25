/**
 * The shaders that draw the wash between two pages: one TSL material for the wash
 * itself and one for the title it carries with the words before that (liquid.ts), on
 * WebGPU and WebGL 2 alike.
 *
 * The wash is three layers with one edge each: two thin films and, behind them, the
 * body. Every point of the window knows how deep it lies behind each edge, so the
 * shader can round the edge off, merge drops into it, light its rim and let it cast a
 * shadow, and the title can set from a liquid as the wash closes over it. The title is the next
 * page's heading, in that heading's place: where the wash has gone, the page's own
 * heading shows instead.
 *
 * The looks that soak (see looks.ts) are painted as ink in paper instead: ink.ts turns
 * each layer's plain edge into a front that has crept through the paper, and says what
 * to paint behind it.
 */
import {
  Fn,
  If,
  atan,
  clamp,
  exp,
  float,
  floor,
  fwidth,
  int,
  length,
  max,
  min,
  mix,
  oneMinus,
  positionGeometry,
  select,
  smoothstep,
  uniform,
  uniformArray,
  varying,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import {
  Color,
  DoubleSide,
  MeshBasicNodeMaterial,
  Vector2,
  Vector3,
  Vector4,
  type Node,
} from 'three/webgpu';
import { createInk, type Coat } from './ink';
import { letteringAt, rimOf, thinnedAt } from './liquid';
import { soaks, spreads, type LetterLook, type WashLook } from './looks';
import type { Pool } from './pool';

/** The layers, back to front in the order they arrive: two films, then the body. */
export const LAYERS = 3;
/** How many drops the shader can draw at once. */
export const DROPS = 8;
/** How opaque the two films are. */
const FILMS = [0.3, 0.62] as const;
/** Drops and neighbouring ribbons run into each other over this many CSS pixels. */
const MELT = 22;
/** The body's rim is lit by this much, fading over this many CSS pixels inwards. */
const RIM = 0.42;
const RIM_WIDTH = 7;
/**
 * The shadow the body (and, fainter, the film before it) casts ahead of its edge: a
 * darker tone of the wash's own colour, close to the edge, so it reads as thickness
 * and not as dirt on the page.
 */
const SHADOW = 0.26;
const FILM_SHADOW = 0.12;
const SHADOW_WIDTH = 9;
const SHADOW_TONE = 0.6;
/** Under ink the title surfaces: all there this deep in the pigment, in CSS pixels. */
const SURFACE = 26;

/** Where a point of the window lies on the wash's way. */
interface Way {
  /** How far along the way, in CSS pixels from where the wash comes in. */
  travel: Node<'float'>;
  /** Its place along the edge, 0…1. */
  along: Node<'float'>;
  /** The length of the whole edge through this point, in CSS pixels. */
  run: Node<'float'>;
}

/** The larger of two depths, rounded off where they meet: two shapes melt into one. */
function melt(a: Node<'float'>, b: Node<'float'>, over: number): Node<'float'> {
  const near = max(float(over).sub(a.sub(b).abs()), 0).div(over);
  return max(a, b).add(near.mul(near).mul(over / 4));
}

/**
 * @param points How many points each layer's edge has (see edge.ts).
 * @param pools The title, and the words before it, as pictures the shader can treat as a
 *   liquid.
 * @param stems Half the thickness of the strokes of each, in its own ems.
 */
export function createWashMaterials(
  look: WashLook,
  points: number,
  letterLook: LetterLook,
  pools: { title: Pool; lead: Pool },
  stems: { title: number; lead: number },
) {
  /** The window, in CSS pixels, and the device pixels in one of them. */
  const size = uniform(new Vector2(1, 1));
  const ratio = uniform(1);
  /** The wash's colour and the title's, as the screen's own (encoded) values… */
  const colour = uniform(new Vector3(1, 1, 0));
  /** …and, for ink, the colour of a place where its pigment has collected. */
  const dense = uniform(new Vector3(1, 0.7, 0));
  /** Ink: seconds that have passed, for what moves by itself. */
  const flow = uniform(0);
  const letters = uniform(new Color(0, 0, 1));
  /** …and the title's where its pigment collects, while it is wet. */
  const lettersDense = uniform(new Color(0, 0, 0.7));
  /** 1 while the wash comes in (it lies behind its edge), -1 while it leaves (ahead of it). */
  const side = uniform(1);
  /** Where each layer's edge is on the way, in CSS pixels. */
  const travels = uniform(new Vector3(0, 0, 0));
  /** How far each point of each edge runs ahead of that: layer after layer. */
  const offsets = uniformArray<'float'>(
    Array.from({ length: LAYERS * points }, () => 0),
    'float',
  );
  /** The drops: where each is (CSS pixels) and its radius; 0 for none. */
  const drops = Array.from({ length: DROPS }, () => uniform(new Vector4(0, 0, 0, 0)));
  /**
   * Which way the wash goes: 0 up from the bottom of the window, 1 outwards from a
   * point. Ribbons only ever go up.
   */
  const radial = uniform(spreads(look) ? 1 : 0);
  /** Outwards: the point it spreads from, and how far from it the way starts. */
  const origin = uniform(new Vector2(0, 0));
  const base = uniform(0);
  /**
   * Ink that spreads from a point in the window starts there as a round drop: whether
   * (1 or 0), and how far from the point the paper's pattern has its full say.
   */
  const seed = uniform(new Vector2(0, 1));
  /** The title sets behind the edge as the wash comes in (0). As it leaves (1), it has set. */
  const leaving = uniform(0);
  /**
   * Where the title is drawn, against where it was read: moved this far, in CSS pixels
   * (as its mesh is).
   */
  const lift = uniform(new Vector2(0, 0));
  /** …and turned a quarter clockwise about the camera's corner before it is moved (1), or not (0). */
  const turn = uniform(0);

  function wayOf(place: Node<'vec2'>): Way {
    const up = { travel: size.y.sub(place.y), along: place.x.div(size.x), run: size.x };
    if (look === 'ribbons') return up;
    const away = place.sub(origin);
    const far = length(away);
    const outwards = radial.greaterThan(0.5);
    return {
      travel: select(outwards, far.sub(base), up.travel),
      // The angle from the right-hand side round to the left, over the top.
      along: select(outwards, clamp(atan(away.y.negate(), away.x).div(Math.PI), 0, 1), up.along),
      run: select(outwards, max(far, 1).mul(Math.PI), up.run),
    };
  }
  /** How much of the paper's pattern counts at a place: less, close to a drop's middle. */
  const stillAt = (place: Node<'vec2'>) => {
    const near = clamp(length(place.sub(origin)).div(seed.y), 0, 1);
    return mix(1, near.mul(near).mul(near.mul(-2).add(3)), seed.x);
  };

  /** A point's offset in a layer's edge; points past either end count as the end. */
  const offsetOf = (layer: number, index: Node<'float'>) =>
    offsets.element(int(clamp(index, 0, points - 1)).add(layer * points));
  const travelOf = (layer: number) => [travels.x, travels.y, travels.z][layer] ?? travels.z;

  /** How deep a point lies in one layer: CSS pixels from its edge, positive inside the wash. */
  function depthOf(way: Way, layer: number): Node<'float'> {
    if (look === 'ribbons') {
      // One band per point, each ending in a half circle. A point of the window lies in
      // its own band or under a neighbour's round end.
      const place = way.along.mul(points);
      const index = clamp(floor(place), 0, points - 1);
      const width = way.run.div(points);
      const radius = width.div(2);
      const across = place.sub(index).sub(0.5);
      const behind = [-1, 0, 1].map((step) =>
        side.mul(
          travelOf(layer)
            .add(offsetOf(layer, index.add(step)))
            .sub(way.travel),
        ),
      );
      const [before = float(0), own = float(0), after = float(0)] = behind;
      const aside = across.mul(width);
      /** A band's own shape: straight sides, and a half circle at its end. */
      const band = (far: Node<'float'>, off: Node<'float'>) =>
        select(
          far.greaterThan(radius),
          radius.sub(off.abs()),
          radius.sub(length(vec2(off, far.sub(radius)))),
        );
      // Inside its band a point is as deep as it is far behind the end, or as near as it
      // is to a side: but a side only counts where the neighbour does not reach, or the
      // seams between bands would show as edges.
      const inside = min(
        select(own.greaterThan(radius), own, band(own, aside)),
        min(radius.add(aside).add(max(before, 0)), radius.sub(aside).add(max(after, 0))),
      );
      // The neighbours' round ends reach towards it, and melt into it where they meet.
      const depth = melt(
        melt(inside, band(before, aside.add(width)), MELT),
        band(after, aside.sub(width)),
        MELT,
      );
      return depth;
    }
    // A smooth curve through the points (Catmull-Rom), and its slope, so that the depth
    // is measured square to the edge and the edge is equally crisp where it is steep.
    const place = way.along.mul(points - 1);
    const index = clamp(floor(place), 0, points - 2);
    const t = place.sub(index);
    const p0 = offsetOf(layer, index.sub(1));
    const p1 = offsetOf(layer, index);
    const p2 = offsetOf(layer, index.add(1));
    const p3 = offsetOf(layer, index.add(2));
    const a = p2.sub(p0);
    const b = p0.mul(2).sub(p1.mul(5)).add(p2.mul(4)).sub(p3);
    const c = p1.mul(3).sub(p0).sub(p2.mul(3)).add(p3);
    const offset = p1.add(a.add(b.mul(t)).add(c.mul(t).mul(t)).mul(t).mul(0.5));
    const slope = a
      .add(b.mul(t).mul(2))
      .add(c.mul(t).mul(t).mul(3))
      .mul(0.5)
      .mul(points - 1)
      .div(way.run);
    const behind = side.mul(travelOf(layer).add(offset).sub(way.travel));
    return behind.div(slope.mul(slope).add(1).sqrt());
  }

  /** How much of a pixel lies deeper than `pixels` inside: 1 well within, 0 well outside. */
  const cover = (pixels: Node<'float'>) => clamp(pixels.mul(ratio).add(0.5), 0, 1);

  const ink = soaks(look) ? createInk(colour, dense, flow) : undefined;

  // The wash: a sheet over the whole window.
  const at = varying(positionGeometry.xy);
  const way = wayOf(at);
  const first = depthOf(way, 0);
  const second = depthOf(way, 1);
  let body = depthOf(way, 2);
  const coats: Coat[] = [];
  if (ink) {
    coats.push(...ink.coats(at, first, second, body, stillAt(at)));
  } else {
    for (const drop of drops) {
      body = melt(body, drop.z.sub(length(at.sub(drop.xy))), MELT);
    }
    const shadowOf = (depth: Node<'float'>, strength: number) =>
      exp(min(depth, 0).div(SHADOW_WIDTH))
        .mul(oneMinus(cover(depth)))
        .mul(strength);
    const dark = colour.mul(SHADOW_TONE);
    const lit = mix(colour, vec3(1, 1, 1), exp(max(body, 0).div(-RIM_WIDTH)).mul(RIM));
    coats.push(
      { tone: colour, amount: cover(first).mul(FILMS[0]) },
      { tone: dark, amount: shadowOf(second, FILM_SHADOW) },
      { tone: colour, amount: cover(second).mul(FILMS[1]) },
      { tone: dark, amount: shadowOf(body, SHADOW) },
      { tone: lit, amount: cover(body) },
    );
  }
  // Painted back to front, each coat over what is there.
  let paint: Node<'vec3'> = vec3(0, 0, 0);
  let alpha: Node<'float'> = float(0);
  for (const { tone, amount } of coats) {
    paint = paint.mul(oneMinus(amount)).add(tone.mul(amount));
    alpha = alpha.mul(oneMinus(amount)).add(amount);
  }

  const sheet = new MeshBasicNodeMaterial({
    transparent: true,
    depthTest: false,
    depthWrite: false,
    // The camera's y runs down the page, which turns every triangle over.
    side: DoubleSide,
  });
  sheet.colorNode = paint.div(max(alpha, 0.0001));
  sheet.opacityNode = alpha;

  // The title, there only where the body is. As the wash comes in it is a liquid near
  // the body's edge and sets into type behind it; as the wash leaves, it meets the
  // page's own heading where the edge has passed: there it has to be plain letters.
  // The words before it, in the owner's hand, are drawn with it, from a picture and in
  // ems of their own. Where they cross a letter neither is drawn, and the wash shows:
  // one colour on the other, they would be lost in it. The page has none for them to
  // meet (but one, see index.ts): they dissolve.
  const place = varying(positionGeometry.xy);
  // (A turned heading runs down the window: a quarter clockwise, where y runs down.)
  const titleAt = varying(
    mix(positionGeometry.xy, vec2(positionGeometry.y.negate(), positionGeometry.x), turn).add(lift),
  );
  /** One lettering, as the shader is told about it. */
  const typeOf = (pool: Pool, stem: number) => ({
    pool,
    stem,
    /** CSS pixels per em, and how much heavier the browser paints the letters, in ems a side. */
    em: uniform(1),
    grow: uniform(0),
    /** They have set this far behind the edge, in CSS pixels. */
    setting: uniform(200),
    /** How far they have dissolved since: 0…1. Always 0 for the title. */
    gone: uniform(0),
  });
  const title = typeOf(pools.title, stems.title);
  const lead = typeOf(pools.lead, stems.lead);
  /** There are words before the title (1) or not (0), within this much of what is drawn. */
  const leadShown = uniform(0);
  const leadWithin = uniform(new Vector4(0, 0, 0, 0));

  /**
   * How much of a pixel one lettering covers at this place, and how dark its wet edge is
   * there. For a shader function: the work is done only `where` asked, and the slopes are
   * taken outside of that, where every pixel takes them.
   */
  function coverOf(
    { pool, stem, em, grow, setting, gone }: ReturnType<typeof typeOf>,
    depth: Node<'float'>,
    where?: Node<'bool'>,
  ) {
    const inside = float(-1).toVar();
    const dry = float(1).toVar();
    const work = () => {
      // How far the letters have set goes by the plain edge, whatever the ink's front does:
      // the paper's pattern would tear them.
      const set = max(clamp(depth.div(setting), 0, 1), leaving)
        .mul(oneMinus(gone))
        .toVar();
      // Most of the picture is no letter, or one that has set: the work is done only where
      // it shows, for the graphics cards that feel it.
      If(set.lessThan(1), () => {
        const lettering = letteringAt(letterLook, pool, stem, {
          place,
          at: titleAt,
          across: (move) => mix(move, vec2(move.y, move.x.negate()), turn),
          em,
          set,
          flow,
        });
        inside.assign(lettering.inside);
        dry.assign(lettering.plain);
        If(gone.greaterThan(0), () => {
          inside.subAssign(thinnedAt(place, em, gone));
        });
      }).Else(() => {
        inside.assign(pool.outline(place).sharp);
      });
      inside.addAssign(grow);
    };
    if (where) If(where, work);
    else work();
    // Set, an edge is one device pixel wide by the size of the type; wet, by how fast the
    // shape falls off there. (Never over more than a few pixels: where the shape jumps,
    // that is no edge.)
    const one = float(1).div(em.mul(ratio));
    const pixel = mix(clamp(fwidth(inside), 1e-5, one.mul(8)), one, dry);
    return { alpha: clamp(inside.div(pixel).add(0.5), 0, 1), rim: rimOf(inside, dry) };
  }

  const lettering = new MeshBasicNodeMaterial({
    transparent: true,
    depthTest: false,
    depthWrite: false,
    side: DoubleSide,
  });
  lettering.fragmentNode = Fn(() => {
    const depth = depthOf(wayOf(titleAt), 2).toVar();
    const letter = coverOf(title, depth);
    const word = coverOf(
      lead,
      depth,
      leadShown
        .greaterThan(0.5)
        .and(place.x.greaterThan(leadWithin.x))
        .and(place.y.greaterThan(leadWithin.y))
        .and(place.x.lessThan(leadWithin.z))
        .and(place.y.lessThan(leadWithin.w)),
    );
    // One or the other, never both: where the words cross a letter, each is cut out of
    // the other.
    const either = letter.alpha.add(word.alpha);
    const alpha = either.sub(letter.alpha.mul(word.alpha).mul(2)).toVar();
    const rim = letter.rim.mul(letter.alpha).add(word.rim.mul(word.alpha)).div(max(either, 1e-4));
    If(alpha.greaterThan(0), () => {
      if (!ink) {
        alpha.mulAssign(cover(depth));
        return;
      }
      // Under ink the letters are there where its own front has passed, and surface in it:
      // only once the pigment has closed over them some way.
      const under = ink.under(titleAt, depth, stillAt(titleAt));
      alpha.mulAssign(under.cover.mul(max(smoothstep(0, SURFACE, under.depth), leaving)));
    });
    return vec4(mix(letters, lettersDense, rim), alpha);
  })();

  return {
    sheet,
    lettering,
    title,
    lead,
    leadShown,
    leadWithin,
    size,
    ratio,
    colour,
    dense,
    flow,
    ink: letters,
    inkDense: lettersDense,
    side,
    travels,
    offsets,
    drops,
    radial,
    origin,
    base,
    seed,
    leaving,
    lift,
    turn,
  };
}
