/**
 * The shader that draws lettering from a distance-field atlas: one TSL material, on
 * WebGPU and WebGL 2 alike. Every point of a letter's box knows how far it is from the
 * letter's outline, so the shader can do more than fill it in: draw it lighter or as an
 * outline, and change that from place to place. Only the effects in use are built in.
 */
import {
  attribute,
  clamp,
  distance,
  dot,
  exp,
  float,
  max,
  min,
  mix,
  oneMinus,
  positionGeometry,
  sin,
  smoothstep,
  texture,
  uniform,
  uv,
  varying,
  vec3,
} from 'three/tsl';
import {
  Color,
  DoubleSide,
  MeshBasicNodeMaterial,
  Vector2,
  Vector3,
  type Node,
  type Texture,
} from 'three/webgpu';
import type { TitleEffect } from './effects';
import { fieldRange, type FontData } from '../lettering/font';
import { createGhost } from '../lettering/ghost';

/** Swell: the share of the arrival over which the letters start one after another. */
const STAGGER = 0.55;
/** Swell: a letter starts as a line this much thinner than its strokes (1 is no line at all). */
const HAIRLINE = 0.88;
/** Swell: a letter is fully opaque after this share of its own arrival. */
const SOLID_BY = 0.12;
/** Outlines are this thick, in ems, and never thinner than MIN_STROKE device pixels. */
const STROKE = 0.011;
const MIN_STROKE = 1.5;
/** Flood: the colour's front is this broad, and wavers by this much, in CSS pixels. */
const FRONT = 140;
const WAVER = 16;
/** Flood: the outlines are all there after this share of the arrival. */
const OUTLINES_BY = 0.25;
/** Thin: how much of their weight the letters lose under the pointer. */
const THIN = 0.7;

/**
 * @param ghostly Whether selected letters go out of focus (see ghost.ts), or are left
 *   to the page to mark.
 */
export function createTitleMaterial(
  effects: ReadonlySet<TitleEffect>,
  atlas: Texture,
  font: FontData,
  ghostly: boolean,
) {
  /** The lettering's colour, as the screen's own (encoded) values. */
  const ink = uniform(new Color(1, 1, 1));
  /** Device pixels per em: how many pixels the distance field is spread over. */
  const size = uniform(1);
  /** How much heavier the browser paints text than its outlines, in device pixels a side. */
  const grow = uniform(0);
  /** How much of the title has arrived, 0…1. */
  const show = uniform(0);
  /** Swell: how far the letters are worn back down to hairlines, 0…1. */
  const wear = uniform(0);
  /** Hollow, thin: where the pointer's lens is (CSS pixels), and how strong (0…1). */
  const lens = uniform(new Vector3(0, 0, 0));
  /** …and how far it reaches, in CSS pixels. */
  const reach = uniform(1);
  /** Drag: where the letters are held, how far they are pulled and how far around (px). */
  const grip = uniform(new Vector2(0, 0));
  const pull = uniform(new Vector2(0, 0));
  const hold = uniform(1);
  /** Flood: where the colour starts, and how far it has to go to cover everything (px). */
  const source = uniform(new Vector2(0, 0));
  const span = uniform(1);
  /** Selections: the time in seconds, and CSS pixels per em. */
  const now = uniform(0);
  const em = uniform(1);

  // Where this corner of a letter's box is, in CSS pixels from the canvas's top-left.
  let place: Node<'vec2'> = positionGeometry.xy;
  /** How much larger than life the letter is drawn. */
  let zoom: Node<'float'> = float(1);
  // A selected letter swells and floats about the middle of its box, on its baseline.
  const anchor = attribute('anchor', 'vec2');
  const ghost = ghostly ? createGhost(now, em, anchor) : undefined;
  if (ghost) {
    zoom = ghost.zoom;
    place = anchor.add(place.sub(anchor).mul(zoom)).add(ghost.shift);
  }
  if (effects.has('drag')) {
    const away = place.sub(grip);
    const held = exp(dot(away, away).div(hold.mul(hold)).negate());
    place = place.add(pull.mul(held));
  }
  const at = varying(place);
  const scale = varying(zoom);
  /** The letter's place in reading order, 0…1. */
  const order = attribute('order', 'float');

  // Distances to the outline in ems, positive inside the letter. Three channels keep
  // corners sharp close to the outline; the fourth is the plain distance, which stays
  // smooth further in and out.
  const field = texture(atlas, uv());
  const range = fieldRange(font);
  const sharp = max(min(field.r, field.g), min(max(field.r, field.g), field.b))
    .sub(0.5)
    .mul(range);
  const soft = field.a.sub(0.5).mul(range);
  /** How far the letter's edge is spread to either side, in ems: out of focus. */
  const blur: Node<'float'> = ghost ? ghost.blur(at) : float(0);
  /**
   * How much of a pixel lies beyond `ems` inside the letter: 1 well within, 0 well
   * outside. The edge crosses one pixel, or the blur.
   */
  const cover = (ems: Node<'float'>) => {
    if (!ghost) return clamp(ems.mul(size).add(0.5), 0, 1);
    const pixels = size.mul(scale);
    const ramp = clamp(
      ems
        .mul(pixels)
        .div(float(1).add(blur.mul(2).mul(pixels)))
        .add(0.5),
      0,
      1,
    );
    const eased = ramp.mul(ramp).mul(float(3).sub(ramp.mul(2)));
    return mix(ramp, eased, smoothstep(0, 0.01, blur));
  };

  /**
   * How far the outline is drawn inside the letter's own, in ems: the letter gets
   * lighter. It starts a little outside, by as much as the browser fattens its text.
   */
  let inset: Node<'float'> = grow.div(size).negate();
  /** How much the letter is opened into an outline, 0…1. */
  let open: Node<'float'> = float(0);
  let opacity: Node<'float'>;

  if (effects.has('swell')) {
    // Each letter starts a little after the one before, as a hairline along the middle
    // of its strokes (an outline drawn almost as far in as they are thick), and
    // fattens from there.
    const progress = clamp(show.sub(order.mul(STAGGER)).div(1 - STAGGER), 0, 1);
    const eased = oneMinus(oneMinus(progress).pow(3));
    // Worn, they go back the way they came, all together.
    const worn = smoothstep(0, 1, wear);
    inset = inset.add(max(oneMinus(eased), worn).mul(font.stem * HAIRLINE));
    opacity = smoothstep(0, SOLID_BY, progress);
  } else if (effects.has('flood')) {
    opacity = clamp(show.div(OUTLINES_BY), 0, 1);
    const waver = sin(at.x.mul(0.021).add(at.y.mul(0.034))).mul(WAVER);
    const front = show.mul(span.add(FRONT + WAVER));
    const flooded = oneMinus(smoothstep(front.sub(FRONT), front, distance(at, source).add(waver)));
    open = max(open, oneMinus(flooded));
  } else {
    opacity = show;
  }

  if (effects.has('hollow') || effects.has('thin')) {
    const near = oneMinus(smoothstep(reach.mul(0.4), reach, distance(at, lens.xy))).mul(lens.z);
    if (effects.has('hollow')) open = max(open, near);
    if (effects.has('thin')) inset = inset.add(near.mul(font.stem * THIN));
  }

  let colour: Node<'color'> | Node<'vec3'> = ink;
  if (ghost) {
    inset = inset.add(ghost.inset(at));
    colour = ghost.paint(colour);
    opacity = opacity.mul(ghost.opacity);
  }

  // The letter itself, from the sharp field unless it is drawn lighter than it is or
  // blurred: further from the outline only the plain distance is reliable.
  const edge = sharp
    .add(soft.sub(sharp).mul(smoothstep(0, 0.012, ghost ? max(inset, 0).add(blur) : inset)))
    .sub(inset);
  const filled = cover(edge);
  // An opened letter keeps a band along its outline and leaves out what lies deeper.
  // Closed, the band is deeper than any letter; it narrows to an outline's thickness,
  // so a letter opens from its middle and its edges stay crisp throughout.
  const stroke = max(float(STROKE), float(MIN_STROKE).div(size));
  const band = stroke.add(oneMinus(open).mul(float(font.depth * 1.12).sub(stroke)));
  const inside = cover(soft.sub(inset).sub(band));

  const material = new MeshBasicNodeMaterial({
    transparent: true,
    depthTest: false,
    depthWrite: false,
    // The camera's y runs down the page, which turns every triangle over.
    side: DoubleSide,
  });
  material.positionNode = vec3(place, 0);
  material.colorNode = colour;
  material.opacityNode = filled.sub(inside).mul(opacity);
  return {
    material,
    ink,
    size,
    grow,
    show,
    wear,
    lens,
    reach,
    grip,
    pull,
    hold,
    source,
    span,
    now,
    em,
    ghost,
  };
}
