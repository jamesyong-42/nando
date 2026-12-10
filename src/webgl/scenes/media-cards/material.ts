/**
 * The shader that draws a card's picture: one TSL material for every card, on WebGPU
 * and WebGL 2 alike. Its uniforms are set to a card's values just before that card is
 * drawn. Only the pointer effects in use are built into it.
 */
import {
  abs,
  cos,
  dot,
  exp,
  float,
  length,
  max,
  min,
  oneMinus,
  sin,
  sRGBTransferOETF,
  texture,
  uniform,
  uv,
  vec2,
  vec3,
} from 'three/tsl';
import { MeshBasicNodeMaterial, Vector2, Vector4, type Node, type Texture } from 'three/webgpu';
import type { CardEffect } from '../../../scripts/lib/card-effects';
import { DROPS } from './ripples';

/** Scroll: how far the middle of a picture trails its edges at full speed, in frame heights. */
const BEND = 0.016;
/**
 * Scroll: how far red and blue part along the scroll at full speed, in frame heights. It
 * grows with the square of the speed: next to nothing at a reading pace, a fringe on a flick.
 */
const SPLIT = 0.002;
/** Tilt: how much light falls on the card near the pointer at a full lean (1 is white). */
const SHEEN = 0.12;
/** Tilt: how far that light reaches, in card sizes (the longer side). */
const SHEEN_REACH = 0.6;
/** Tilt: how much brighter the side under the pointer is than the far side at a full lean. */
const SHADE = 0.1;
/** Drag, ripple, strum: how far red and blue part, as a share of how far the picture moves. */
const DRAG_FRINGE = 0.05;
const RIPPLE_FRINGE = 0.16;
const STRUM_FRINGE = 0.1;
/** Ripple: how far a ring pushes the picture, its wavelength and its breadth, in CSS pixels. */
const RIPPLE_HEIGHT = 12;
const RIPPLE_LENGTH = 110;
const RIPPLE_BREADTH = 55;
/** Ripple: how much lighter the steepest slope facing the light is than still water. */
const RIPPLE_GLINT = 0.1;
/** Ripple: where that light comes from: above and to the left. */
const RIPPLE_LIGHT = [-Math.SQRT1_2, -Math.SQRT1_2] as const;
/**
 * A still that is shown smaller than it is: Chromium draws it from its halved copies
 * (mipmaps), blending the two nearest in size, and half a level sharper than the size
 * alone would say. The shader does the same.
 */
const SHARPER = -0.5;
/** Strum: how far a string slides at most, in CSS pixels. */
const STRUM_TRAVEL = 26;
/** Strum: how much lighter or darker a string is at the end of its travel. */
const STRUM_GLINT = 0.1;

/**
 * @param standIn Stands in for the picture until a card's own is set. three.js builds
 *   the shader for this kind of texture: a material built with a still picture is for
 *   still pictures, one built with a video texture is for videos.
 * @param slack Stands in for a card's strings (see strings.ts): one texel at rest.
 * @param still The pictures are stills, which come with smaller copies of themselves.
 */
export function createCardMaterial(
  effects: ReadonlySet<CardEffect>,
  standIn: Texture,
  slack: Texture,
  still: boolean,
) {
  /** The followed scroll speed, −1…1 (see ScrollSpeed). */
  const amount = uniform(0);
  /** How the page places the media: scaled about its centre, then shifted (see pose.ts). */
  const shift = uniform(new Vector2(0, 0));
  const scale = uniform(1);
  /** The share of the picture that the frame shows, and where on the picture its middle lies (see cover.ts). */
  const fit = uniform(new Vector2(1, 1));
  const centre = uniform(new Vector2(0.5, 0.5));
  /** The frame's size in CSS pixels. */
  const size = uniform(new Vector2(1, 1));
  /** Tilt: where the pointer is on the card, −1…1 each way. */
  const lean = uniform(new Vector2(0, 0));
  /** Drag: where the picture is held (0…1), how far it is pulled and how far around (px). */
  const grip = uniform(new Vector2(0.5, 0.5));
  const pull = uniform(new Vector2(0, 0));
  const reach = uniform(1);
  /** Ripple: each ring's centre (0…1), its radius (px) and its strength. */
  const rings = Array.from({ length: DROPS }, () => uniform(new Vector4(0, 0, 0, 0)));

  // Position in the frame, from its top-left corner: 0…1, and in CSS pixels.
  const frame = vec2(uv().x, oneMinus(uv().y));
  const place = frame.mul(size);

  // The pointer effects move the picture about: each point of the frame takes its colour
  // from `offset` pixels away, red and blue from `fringe` pixels to either side of that.
  let offset: Node<'vec2'> = vec2(0, 0);
  let fringe: Node<'vec2'> = vec2(0, 0);
  let glint: Node<'float'> = float(0);

  if (effects.has('drag')) {
    const away = place.sub(grip.mul(size));
    const held = exp(dot(away, away).div(reach.mul(reach)).negate());
    const pulled = pull.mul(held);
    offset = offset.sub(pulled);
    fringe = fringe.add(pulled.mul(DRAG_FRINGE));
  }

  if (effects.has('ripple')) {
    /** Radians of wave per pixel. */
    const turn = (2 * Math.PI) / RIPPLE_LENGTH;
    const light = vec2(...RIPPLE_LIGHT);
    for (const ring of rings) {
      const away = place.sub(ring.xy.mul(size));
      const distance = length(away);
      const outwards = away.div(max(distance, 1));
      // A short train of waves that travels outwards with the ring: its height, and
      // how steeply it rises outwards (as a share of the steepest a wave gets).
      const front = distance.sub(ring.z);
      const phase = front.mul(turn);
      const train = exp(
        front
          .mul(front)
          .div(RIPPLE_BREADTH ** 2)
          .negate(),
      ).mul(ring.w);
      const height = sin(phase).mul(train);
      const steepness = cos(phase)
        .sub(sin(phase).mul(front.mul(2 / (turn * RIPPLE_BREADTH ** 2))))
        .mul(train);
      // The water bends the picture under it, and its slopes catch the light.
      const push = outwards.mul(height.mul(RIPPLE_HEIGHT));
      offset = offset.add(push);
      fringe = fringe.add(push.mul(RIPPLE_FRINGE));
      glint = glint.add(steepness.mul(dot(outwards, light)).mul(RIPPLE_GLINT));
    }
  }

  // Strum: how far the string under this point has slid, −1…1 (a byte around 128). A
  // string that has slid also catches more or less light, so the strings show on plain
  // parts of a picture too.
  const strings = effects.has('strum') ? texture(slack, vec2(frame.x, 0.5)) : undefined;
  if (strings) {
    const slid = strings.r.mul(255).sub(128).div(127);
    const slide = vec2(0, slid.mul(STRUM_TRAVEL));
    offset = offset.add(slide);
    fringe = fringe.add(slide.mul(STRUM_FRINGE));
    glint = glint.add(slid.mul(STRUM_GLINT));
  }

  // The picture as the page shows it: undo the transform the page gives its media.
  const media = frame.add(offset.div(size)).sub(shift.add(0.5)).div(scale).add(0.5);
  // Scrolling down moves the page up; the middle of the picture stays behind.
  const across = media.x.sub(0.5).mul(2);
  const bend = amount.mul(BEND).mul(oneMinus(across.mul(across)));
  const bent = vec2(media.x, media.y.sub(bend));
  const split = vec2(0, amount.mul(abs(amount)).mul(SPLIT)).add(fringe.div(size).div(scale));
  // The part of the picture that the frame shows (`object-fit: cover`, or a crop), then
  // into texture coordinates, where v runs upwards.
  const sample = (at: Node<'vec2'>) => {
    const covered = at.sub(0.5).mul(fit).add(centre);
    const picture = texture(standIn, vec2(covered.x, oneMinus(covered.y)));
    return still ? picture.bias(float(SHARPER)) : picture;
  };
  const pictures = [sample(bent.sub(split)), sample(bent), sample(bent.add(split))] as const;
  // Textures give linear light. The shader turns it back into the screen's encoding
  // itself: left to the renderer, that would take an extra buffer for every canvas
  // (see `create` in index.ts). The light below is then added as the eye sees it.
  const linear = vec3(pictures[0].r, pictures[1].g, pictures[2].b);
  // The function's own type does not say what it returns: a colour, like its argument.
  let colour = sRGBTransferOETF(linear) as Node<'vec3'>;

  if (effects.has('ripple') || effects.has('strum')) colour = colour.add(glint);

  if (effects.has('tilt')) {
    // The card leans away under the pointer. That side catches the light, and a soft
    // glow sits where the pointer is; both vanish as the card comes back flat.
    const centre = frame.sub(0.5);
    const away = centre.sub(lean.mul(0.5)).mul(size);
    const glowReach = max(size.x, size.y).mul(SHEEN_REACH);
    const glow = exp(dot(away, away).div(glowReach.mul(glowReach)).negate());
    const sheen = glow.mul(min(length(lean), 1)).mul(SHEEN);
    colour = colour.mul(dot(centre, lean).mul(SHADE).add(1)).add(sheen);
  }

  const material = new MeshBasicNodeMaterial({ depthTest: false, depthWrite: false });
  material.colorNode = colour;
  return {
    material,
    amount,
    shift,
    scale,
    fit,
    centre,
    size,
    lean,
    grip,
    pull,
    reach,
    rings,
    pictures,
    strings,
  };
}
