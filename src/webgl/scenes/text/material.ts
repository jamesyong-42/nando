/**
 * The shader that draws running text from a distance-field atlas: one TSL material, on
 * WebGPU and WebGL 2 alike. Each letter knows when it started to arrive and the point
 * it stands on, so the shader can bring it in and move it as a whole, and every point
 * of it knows how far it is from the outline, so it can be blurred or made heavier.
 * Only the effects in use are built in.
 */
import {
  attribute,
  clamp,
  distance,
  float,
  length,
  max,
  min,
  mix,
  oneMinus,
  positionGeometry,
  smoothstep,
  step,
  texture,
  uniform,
  uv,
  varying,
  vec2,
  vec3,
} from 'three/tsl';
import {
  Color,
  DoubleSide,
  MeshBasicNodeMaterial,
  Vector3,
  type Node,
  type Texture,
} from 'three/webgpu';
import { fieldRange, type FontData } from '../lettering/font';
import { createGhost } from '../lettering/ghost';
import { DURATION } from './arrival';
import type { TextEffects } from './effects';
import { MAGNIFY } from './loupe';

/** Focus: how far a letter's edge is spread at the start, in ems to either side. */
const BLUR = 0.085;
/** Focus, rise: a letter is fully opaque after this share of its arrival. */
const CLEAR_BY = 0.45;
/** Rise: a letter starts this far below its line, in ems, hidden under the line's edge… */
const RISE = 1.1;
/** …which lies this far below the baseline, just under the descenders. */
const EDGE = 0.3;
/** Swell, and text the page wears down: a letter as a line this much thinner than its strokes. */
const HAIRLINE = 0.88;
/** Swell: a letter is fully opaque after this share of its arrival… */
const SOLID_BY = 0.12;
/** …and swings past its own weight by about a tenth before it settles. */
const SWING = 1.4;
/** Bold: how much weight the letters put on under the pointer, in ems on each side. */
const BOLD = 0.013;
/** Bold: the share of the pointer's reach within which the change is complete. */
const CORE = 0.3;
/** Tint: the shares of the pointer's reach between which one colour gives way to the other. */
const TINT_FROM = 0.45;
const TINT_TO = 0.75;

/**
 * @param ghostly Whether selected letters go out of focus (see ghost.ts), or are left
 *   to the page to mark.
 */
export function createTextMaterial(
  effects: TextEffects,
  atlas: Texture,
  font: FontData,
  ghostly: boolean,
) {
  /** The text's colour and the colour it is tinted, as the screen's own (encoded) values. */
  const ink = uniform(new Color(1, 1, 1));
  const tint = uniform(new Color(1, 1, 1));
  /** Device pixels per em: how many pixels the distance field is spread over. */
  const size = uniform(1);
  /** CSS pixels per em. */
  const em = uniform(1);
  /** The time, in seconds, on the clock the letters' start times are on. */
  const now = uniform(0);
  /** How much heavier the browser paints text than its outlines, in device pixels a side. */
  const grow = uniform(0);
  /** How far the page has worn the text down to hairlines, 0…1, as it wears its titles. */
  const wear = uniform(0);
  /** Where the pointer's lens is (CSS pixels), and how strong (0…1). */
  const lens = uniform(new Vector3(0, 0, 0));
  /** …and how far it reaches, in CSS pixels. */
  const reach = uniform(1);

  /** The point this letter stands on and moves about, and when it started to arrive. */
  const anchor = attribute('anchor', 'vec2');
  const born = attribute('born', 'float');
  const progress = clamp(now.sub(born).div(DURATION), 0, 1);
  const eased = oneMinus(oneMinus(progress).pow(3));
  const ghost = ghostly ? createGhost(now, em, anchor) : undefined;

  // Where this corner of the letter's box is, in CSS pixels from the canvas's top-left.
  let middle: Node<'vec2'> = anchor;
  let zoom: Node<'float'> = float(1);
  if (effects.touches.has('loupe')) {
    // See loupe.ts: the same sum, for every letter.
    const away = anchor.sub(lens.xy);
    const along = min(length(away).div(reach), 1);
    const rest = oneMinus(along);
    const amount = lens.z.mul(MAGNIFY);
    zoom = float(1).add(
      amount
        .mul(rest)
        .mul(rest)
        .mul(oneMinus(along.mul(4))),
    );
    middle = lens.xy.add(away.mul(float(1).add(amount.mul(rest).mul(rest).mul(rest))));
  }
  if (ghost) zoom = zoom.mul(ghost.zoom);
  let place = middle.add(positionGeometry.xy.sub(anchor).mul(zoom));
  if (ghost) place = place.add(ghost.shift);
  if (effects.arrival === 'rise') {
    place = place.add(vec2(0, oneMinus(eased).mul(em).mul(RISE)));
  }
  const at = varying(place);
  const scale = varying(zoom);
  const arrived = varying(progress);

  // Distances to the outline in ems, positive inside the letter. Three channels keep
  // corners sharp close to the outline; the fourth is the plain distance, which stays
  // smooth further in and out.
  const field = texture(atlas, uv());
  const range = fieldRange(font);
  const sharp = max(min(field.r, field.g), min(max(field.r, field.g), field.b))
    .sub(0.5)
    .mul(range);
  const soft = field.a.sub(0.5).mul(range);

  /** How far the outline is drawn inside the letter's own, in ems; outside it if negative. */
  let inset: Node<'float'> = grow.div(size).negate();
  /** How far the edge is spread to either side, in ems. */
  let blur: Node<'float'> = float(0);
  let opacity: Node<'float'> = float(1);
  /** 0 where the letter is hidden behind something. */
  let mask: Node<'float'> = float(1);

  if (effects.arrival === 'focus') {
    const early = oneMinus(arrived);
    blur = early.mul(early).mul(BLUR);
    opacity = smoothstep(0, CLEAR_BY, arrived);
  } else if (effects.arrival === 'rise') {
    opacity = smoothstep(0, CLEAR_BY, arrived);
    // Until it has arrived, nothing of a letter shows below its line's edge.
    const edge = varying(anchor.y).add(em.mul(EDGE));
    mask = max(step(1, arrived), step(at.y, edge));
  } else if (effects.arrival === 'swell') {
    // A hairline along the middle of the strokes fattens, a little past the letter's
    // own weight, and settles.
    const back = arrived.sub(1);
    const swung = float(1).add(
      back
        .mul(back)
        .mul(back)
        .mul(SWING + 1)
        .add(back.mul(back).mul(SWING)),
    );
    inset = inset.add(oneMinus(swung).mul(font.stem * HAIRLINE));
    opacity = smoothstep(0, SOLID_BY, arrived);
  }

  inset = inset.add(smoothstep(0, 1, wear).mul(font.stem * HAIRLINE));

  let colour: Node<'color'> | Node<'vec3'> = ink;
  if (effects.touches.has('bold') || effects.touches.has('tint')) {
    const near = oneMinus(smoothstep(reach.mul(CORE), reach, distance(at, lens.xy))).mul(lens.z);
    if (effects.touches.has('bold')) inset = inset.sub(near.mul(BOLD));
    if (effects.touches.has('tint')) {
      // A narrower edge than the weight has: half-way between the two colours is muddy.
      const spot = distance(at, lens.xy);
      colour = mix(
        ink,
        tint,
        oneMinus(smoothstep(reach.mul(TINT_FROM), reach.mul(TINT_TO), spot)).mul(lens.z),
      );
    }
  }

  if (ghost) {
    blur = blur.add(ghost.blur(at));
    inset = inset.add(ghost.inset(at));
    colour = ghost.paint(colour);
    opacity = opacity.mul(ghost.opacity);
  }

  // The letter from the sharp field, unless it is drawn lighter or blurred: further
  // from the outline only the plain distance is reliable.
  const far = smoothstep(0, 0.012, max(inset, 0).add(blur));
  const edge = sharp.add(soft.sub(sharp).mul(far)).sub(inset);
  // How much of a pixel the letter covers: the edge crosses one pixel, or the blur.
  const pixel = float(1).div(size.mul(scale));
  const ramp = clamp(edge.div(pixel.add(blur.mul(2))).add(0.5), 0, 1);
  const smooth = ramp.mul(ramp).mul(float(3).sub(ramp.mul(2)));
  const cover = mix(ramp, smooth, smoothstep(0, 0.01, blur));

  const material = new MeshBasicNodeMaterial({
    transparent: true,
    depthTest: false,
    depthWrite: false,
    // The camera's y runs down the page, which turns every triangle over.
    side: DoubleSide,
  });
  material.positionNode = vec3(place, 0);
  material.colorNode = colour;
  material.opacityNode = cover.mul(opacity).mul(mask);
  return { material, ink, tint, size, em, now, grow, wear, lens, reach, ghost };
}
