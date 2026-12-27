/**
 * The heading the wash carries, as one picture that a shader can treat as a liquid.
 *
 * Drawn letter by letter from the atlas, a letter ends at its own box: it cannot sag out
 * of it or run into the next. So the whole heading is drawn once into two pictures off
 * the page, each time it is read, and the shader (liquid.ts) works from those:
 *
 * - the letters themselves, as the distance to their outline: crisp at any threshold;
 * - the same letters blurred, a little and a lot. Where a blurred picture is cut off at
 *   a level, shapes behave as liquids do: corners round off, narrow gaps fill, thin
 *   strokes bead, and what lies close together runs together.
 *
 * Both are laid out as the heading is read, in its own place.
 */
import { clamp, float, max, min, texture, uniform, uv, vec2, vec4 } from 'three/tsl';
import {
  BufferGeometry,
  CustomBlending,
  DoubleSide,
  HalfFloatType,
  LinearFilter,
  MaxEquation,
  Mesh,
  MeshBasicNodeMaterial,
  OneFactor,
  OrthographicCamera,
  PlaneGeometry,
  RenderTarget,
  RGFormat,
  Scene,
  Vector2,
  type Node,
  type Texture,
  type WebGPURenderer,
} from 'three/webgpu';
import { fieldRange, type FontData } from '../lettering/font';

/** Room around the lettering for what runs out of it, in ems. */
export const ROOM = 0.6;
/** The blurred picture has this many pixels to an em, whatever the size of the letters. */
const COARSE = 56;
/** How far the two blurs reach (their standard deviations), in ems. */
export const BLURS = { little: 0.042, lots: 0.105 } as const;
/**
 * Each blur samples out to this many deviations, a pixel of its picture at a time: with
 * wider steps the letters' upright edges come through as a comb.
 */
const TAIL = 2.9;
/** No picture is wider or taller than this many pixels: every GPU in use has that. */
const LARGEST = 4096;
/** Distances are kept with this added, so that a picture cleared to nothing is far outside. */
const OUTSIDE = 0.5;

/** The part of the canvas's plane the pictures cover, in CSS pixels. */
export interface Region {
  left: number;
  top: number;
  width: number;
  height: number;
}

const picture = () =>
  new RenderTarget(1, 1, {
    type: HalfFloatType,
    format: RGFormat,
    magFilter: LinearFilter,
    minFilter: LinearFilter,
    depthBuffer: false,
    generateMipmaps: false,
  });

export class Pool {
  /** Where the pictures lie. */
  readonly region: Region = { left: 0, top: 0, width: 1, height: 1 };
  private readonly corner = uniform(new Vector2(0, 0));
  private readonly extent = uniform(new Vector2(1, 1));
  /** How much heavier the browser paints text than its outlines, in ems a side. */
  private readonly grow = uniform(0);
  /** One pixel of the blurred picture, as a share of it. */
  private readonly texel = uniform(new Vector2(1, 1));
  private readonly crisp = picture();
  private readonly across = picture();
  private readonly soft = picture();
  private readonly camera = new OrthographicCamera(0, 1, 0, 1, -1, 1);
  private readonly letters: Mesh<BufferGeometry, MeshBasicNodeMaterial>;
  private readonly page = new Mesh(new PlaneGeometry(2, 2));
  private readonly lettersScene = new Scene();
  private readonly pageScene = new Scene();
  private readonly pageCamera = new OrthographicCamera(-1, 1, 1, -1, -1, 1);
  private readonly blurAcross: MeshBasicNodeMaterial;
  private readonly blurDown: MeshBasicNodeMaterial;

  /**
   * @param written The atlas says when a pen gets to each place, where a font's has its
   * second kind of distance (scripts/hand-atlas.ts).
   */
  constructor(
    atlas: Texture,
    font: FontData,
    readonly written = false,
  ) {
    const field = texture(atlas, uv());
    const range = fieldRange(font);
    const sharp = max(min(field.r, field.g), min(max(field.r, field.g), field.b));
    const inEms = (value: Node<'float'>) => value.sub(0.5).mul(range).add(OUTSIDE);
    const draw = new MeshBasicNodeMaterial({
      // Neighbouring letters' boxes overlap: a point belongs to the letter it is deepest in.
      transparent: true,
      blending: CustomBlending,
      blendEquation: MaxEquation,
      blendSrc: OneFactor,
      blendDst: OneFactor,
      depthTest: false,
      depthWrite: false,
      side: DoubleSide,
    });
    draw.fragmentNode = vec4(inEms(sharp), written ? field.a : inEms(field.a), 0, 1);
    this.letters = new Mesh(new BufferGeometry(), draw);
    this.letters.frustumCulled = false;
    this.lettersScene.add(this.letters);
    this.page.frustumCulled = false;
    this.pageScene.add(this.page);

    /** How much of a pixel of the blurred picture the letters cover at a place in it. */
    const covered = (at: Node<'vec2'>) => {
      const distance = texture(this.crisp.texture, at);
      return clamp(distance.r.sub(OUTSIDE).add(this.grow).mul(COARSE).add(0.5), 0, 1);
    };
    this.blurAcross = this.blur(vec2(1, 0), (at) => {
      const cover = covered(at);
      return vec2(cover, cover);
    });
    this.blurDown = this.blur(vec2(0, 1), (at) => texture(this.across.texture, at).rg);
  }

  /** One direction of both blurs at once: the little one in red, the other in green. */
  private blur(way: Node<'vec2'>, read: (at: Node<'vec2'>) => Node<'vec2'>) {
    const at = uv();
    const blurred = (reach: number, part: 'x' | 'y') => {
      const deviation = reach * COARSE;
      const taps = Math.ceil(TAIL * deviation);
      let sum: Node<'float'> = float(0);
      let weights = 0;
      for (let tap = -taps; tap <= taps; tap++) {
        const weight = Math.exp(-((tap / deviation) ** 2) / 2);
        sum = sum.add(read(at.add(way.mul(this.texel).mul(tap)))[part].mul(weight));
        weights += weight;
      }
      return sum.div(weights);
    };
    const material = new MeshBasicNodeMaterial({ depthTest: false, depthWrite: false });
    material.fragmentNode = vec4(blurred(BLURS.little, 'x'), blurred(BLURS.lots, 'y'), 0, 1);
    return material;
  }

  /**
   * Draws the pictures.
   *
   * @param quads The letters' boxes, as `buildQuads` gives them.
   * @param bounds The box around all of them, in CSS pixels.
   * @param em The font size in CSS pixels.
   * @param grow See `paintedGrowth`: in device pixels.
   */
  pour(
    renderer: WebGPURenderer,
    quads: BufferGeometry,
    bounds: { left: number; top: number; right: number; bottom: number },
    em: number,
    ratio: number,
    grow: number,
  ) {
    // From whole device pixel to whole device pixel: where the letters are at rest, a
    // pixel of the picture is a pixel of the canvas.
    const room = ROOM * em;
    const left = Math.floor((bounds.left - room) * ratio) / ratio;
    const top = Math.floor((bounds.top - room) * ratio) / ratio;
    const columns = Math.ceil((bounds.right + room - left) * ratio);
    const rows = Math.ceil((bounds.bottom + room - top) * ratio);
    const { region } = this;
    region.left = left;
    region.top = top;
    region.width = columns / ratio;
    region.height = rows / ratio;
    this.corner.value.set(left, top);
    this.extent.value.set(region.width, region.height);
    this.grow.value = grow / (em * ratio);

    const least = Math.min(1, LARGEST / Math.max(columns, rows));
    this.crisp.setSize(Math.round(columns * least), Math.round(rows * least));
    const wide = Math.min(LARGEST, Math.ceil((region.width / em) * COARSE));
    const high = Math.min(LARGEST, Math.ceil((region.height / em) * COARSE));
    this.across.setSize(wide, high);
    this.soft.setSize(wide, high);
    this.texel.value.set(1 / wide, 1 / high);

    this.letters.geometry = quads;
    this.camera.left = left;
    this.camera.right = left + region.width;
    this.camera.top = top;
    this.camera.bottom = top + region.height;
    this.camera.updateProjectionMatrix();
    const before = renderer.getRenderTarget();
    renderer.setRenderTarget(this.crisp);
    renderer.render(this.lettersScene, this.camera);
    this.page.material = this.blurAcross;
    renderer.setRenderTarget(this.across);
    renderer.render(this.pageScene, this.pageCamera);
    this.page.material = this.blurDown;
    renderer.setRenderTarget(this.soft);
    renderer.render(this.pageScene, this.pageCamera);
    renderer.setRenderTarget(before);
  }

  private at(place: Node<'vec2'>) {
    return place.sub(this.corner).div(this.extent);
  }
  /**
   * The distance to the letters' outline at a place, in ems, positive inside: with the
   * corners kept (`sharp`), and rounded (`soft`), which holds further from the outline.
   */
  outline(place: Node<'vec2'>) {
    const distance = texture(this.crisp.texture, this.at(place)).level(float(0));
    const sharp = distance.r.sub(OUTSIDE);
    // (Handwriting has no sharp corners to round.)
    return { sharp, soft: this.written ? sharp : distance.g.sub(OUTSIDE) };
  }
  /** When the pen gets to a place, as a share of the writing: of a `written` pool only. */
  turn(place: Node<'vec2'>) {
    return texture(this.crisp.texture, this.at(place)).level(float(0)).g;
  }
  /** How much of what is around a place is letter, 0…1: close around it (x), and wider (y). */
  around(place: Node<'vec2'>): Node<'vec2'> {
    return texture(this.soft.texture, this.at(place)).level(float(0)).rg;
  }

  dispose() {
    for (const target of [this.crisp, this.across, this.soft]) target.dispose();
    for (const material of [this.letters.material, this.blurAcross, this.blurDown]) {
      material.dispose();
    }
    this.page.geometry.dispose();
  }
}
