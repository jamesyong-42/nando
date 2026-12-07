/**
 * The shaders that draw the wash between two pages: one TSL material for the wash
 * itself and one for the title it carries, on WebGPU and WebGL 2 alike.
 *
 * The wash is three layers with one edge each: two thin films and, behind them, the
 * body. Every point of the window knows how deep it lies behind each edge, so the
 * shader can round the edge off, merge drops into it, light its rim and let it cast a
 * shadow, and the title can thicken as the wash closes over it. The title is the next
 * page's heading, in that heading's place: where the wash has gone, the page's own
 * heading shows instead.
 */
import {
  atan,
  clamp,
  exp,
  float,
  floor,
  int,
  length,
  max,
  min,
  mix,
  oneMinus,
  positionGeometry,
  select,
  smoothstep,
  texture,
  uniform,
  uniformArray,
  uv,
  varying,
  vec2,
  vec3,
} from 'three/tsl';
import {
  Color,
  DoubleSide,
  MeshBasicNodeMaterial,
  Vector2,
  Vector3,
  Vector4,
  type Node,
  type Texture,
} from 'three/webgpu';
import { fieldRange, type FontData } from '../lettering/font';
import type { WashLook } from './looks';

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
/** The title is a hairline at the edge and has its full weight this deep in, in CSS pixels. */
const SWELL = 190;
/** …starting as a line this much thinner than its strokes (1 is no line at all). */
const HAIRLINE = 0.86;

/** Where a point of the window lies on the wash's way. */
interface Way {
  /** How far along the way, in CSS pixels from where the wash comes in. */
  travel: Node<'float'>;
  /** Its place along the edge, 0…1. */
  along: Node<'float'>;
  /** The length of the whole edge through this point, in CSS pixels. */
  run: Node<'float'>;
}

/** How deep a point lies in one layer. */
interface Depth {
  /** The distance to the layer's edge, in CSS pixels: positive inside the wash. */
  depth: Node<'float'>;
  /** How far behind the edge the point is, along the way: what the title thickens by. */
  soak: Node<'float'>;
}

/** The larger of two depths, rounded off where they meet: two shapes melt into one. */
function melt(a: Node<'float'>, b: Node<'float'>, over: number): Node<'float'> {
  const near = max(float(over).sub(a.sub(b).abs()), 0).div(over);
  return max(a, b).add(near.mul(near).mul(over / 4));
}

/**
 * @param points How many points each layer's edge has (see edge.ts).
 */
export function createWashMaterials(
  look: WashLook,
  points: number,
  atlas: Texture,
  font: FontData,
) {
  /** The window, in CSS pixels, and the device pixels in one of them. */
  const size = uniform(new Vector2(1, 1));
  const ratio = uniform(1);
  /** The wash's colour and the title's, as the screen's own (encoded) values. */
  const colour = uniform(new Vector3(1, 1, 0));
  const ink = uniform(new Color(0, 0, 1));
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
  /** Bloom: the middle the dome swells from, and how far from it the way starts. */
  const origin = uniform(new Vector2(0, 0));
  const base = uniform(0);
  /** The title: device pixels per em, how much it thins towards the edge (0…1)… */
  const em = uniform(1);
  const swell = uniform(1);
  /** …and how much heavier the browser paints text than its outlines, in device pixels a side. */
  const grow = uniform(0);

  function wayOf(place: Node<'vec2'>): Way {
    if (look === 'bloom') {
      const away = place.sub(origin);
      const far = length(away);
      return {
        travel: far.sub(base),
        // The angle from the right-hand side round to the left, over the top.
        along: clamp(atan(away.y.negate(), away.x).div(Math.PI), 0, 1),
        run: max(far, 1).mul(Math.PI),
      };
    }
    return { travel: size.y.sub(place.y), along: place.x.div(size.x), run: size.x };
  }

  /** A point's offset in a layer's edge; points past either end count as the end. */
  const offsetOf = (layer: number, index: Node<'float'>) =>
    offsets.element(int(clamp(index, 0, points - 1)).add(layer * points));
  const travelOf = (layer: number) => [travels.x, travels.y, travels.z][layer] ?? travels.z;

  function depthOf(way: Way, layer: number): Depth {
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
      return { depth, soak: own };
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
    return { depth: behind.div(slope.mul(slope).add(1).sqrt()), soak: behind };
  }

  /** How much of a pixel lies deeper than `pixels` inside: 1 well within, 0 well outside. */
  const cover = (pixels: Node<'float'>) => clamp(pixels.mul(ratio).add(0.5), 0, 1);

  // The wash: a sheet over the whole window.
  const at = varying(positionGeometry.xy);
  const way = wayOf(at);
  const first = depthOf(way, 0).depth;
  const second = depthOf(way, 1).depth;
  let body = depthOf(way, 2).depth;
  for (const drop of drops) {
    body = melt(body, drop.z.sub(length(at.sub(drop.xy))), MELT);
  }
  // Painted back to front, each over what is there: film, shadow, film, shadow, body.
  let paint: Node<'vec3'> = vec3(0, 0, 0);
  let alpha: Node<'float'> = float(0);
  const over = (tone: Node<'vec3'>, amount: Node<'float'>) => {
    paint = paint.mul(oneMinus(amount)).add(tone.mul(amount));
    alpha = alpha.mul(oneMinus(amount)).add(amount);
  };
  const shadowOf = (depth: Node<'float'>, strength: number) =>
    exp(min(depth, 0).div(SHADOW_WIDTH))
      .mul(oneMinus(cover(depth)))
      .mul(strength);
  const dark = colour.mul(SHADOW_TONE);
  over(colour, cover(first).mul(FILMS[0]));
  over(dark, shadowOf(second, FILM_SHADOW));
  over(colour, cover(second).mul(FILMS[1]));
  over(dark, shadowOf(body, SHADOW));
  const lit = mix(colour, vec3(1, 1, 1), exp(max(body, 0).div(-RIM_WIDTH)).mul(RIM));
  over(lit, cover(body));

  const sheet = new MeshBasicNodeMaterial({
    transparent: true,
    depthTest: false,
    depthWrite: false,
    // The camera's y runs down the page, which turns every triangle over.
    side: DoubleSide,
  });
  sheet.colorNode = paint.div(max(alpha, 0.0001));
  sheet.opacityNode = alpha;

  // The title: lettering from the atlas, there only where the body is. As the wash
  // comes in, it is thinner the nearer the body's edge; as the wash leaves, it keeps
  // its weight, to meet the page's own heading where the edge has passed.
  const titleAt = varying(positionGeometry.xy);
  const under = depthOf(wayOf(titleAt), 2);
  const field = texture(atlas, uv());
  const range = fieldRange(font);
  const sharp = max(min(field.r, field.g), min(max(field.r, field.g), field.b))
    .sub(0.5)
    .mul(range);
  const soft = field.a.sub(0.5).mul(range);
  const thin = oneMinus(smoothstep(0, SWELL, under.soak)).mul(swell);
  const inset = grow
    .div(em)
    .negate()
    .add(thin.mul(font.stem * HAIRLINE));
  const edge = sharp.add(soft.sub(sharp).mul(smoothstep(0, 0.012, inset))).sub(inset);
  const title = new MeshBasicNodeMaterial({
    transparent: true,
    depthTest: false,
    depthWrite: false,
    side: DoubleSide,
  });
  title.colorNode = ink;
  title.opacityNode = clamp(edge.mul(em).add(0.5), 0, 1).mul(cover(under.depth));

  return {
    sheet,
    title,
    size,
    ratio,
    colour,
    ink,
    side,
    travels,
    offsets,
    drops,
    origin,
    base,
    em,
    swell,
    grow,
  };
}
