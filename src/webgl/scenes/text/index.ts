/**
 * Running text redrawn from a distance-field atlas of its font: the home statement, the
 * archive rows and the case-study copy. The HTML text stays in place and does the
 * layout; a canvas over each block draws the same letters where the page put them, so
 * that they can arrive as they scroll into view and answer the pointer (see effects.ts).
 * A block's canvas shows only while it draws something of that kind; the rest of the
 * time the page is its HTML.
 */
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  LinearSRGBColorSpace,
  Mesh,
  OrthographicCamera,
  Scene,
} from 'three/webgpu';
import { GATE_OPENS, gateHolds } from '../../../scripts/lib/gate';
import { Spring } from '../../../scripts/lib/spring';
import { tuned } from '../../../scripts/tuning';
import type { SceneInstance, Stage, Surface } from '../../types';
import { hasAtlas, loadAtlas } from '../lettering/atlas';
import type { FontData } from '../lettering/font';
import { buildQuads, isDrawn, type Quads } from '../lettering/layout';
import { CALM, Picks, stirred, waveDelay } from '../lettering/picks';
import { isPainted, paintedOrigin, readPlacements, type Source } from '../lettering/read';
import { chosenLetters, ghostOf } from '../lettering/selection';
import { paintedGrowth } from '../lettering/weight';
import { allArrived, letterStart, progress, SEEN, startLines, WAITING } from './arrival';
import { textEffects } from './effects';
import { spread } from './loupe';
import { createTextMaterial } from './material';

/** A canvas over each block of text. */
export const surfaces = true;

/** Text smaller than this, in CSS pixels, stays HTML: there is too little to see. */
const MIN_SIZE = 18;
/** How far around the pointer the letters change, in ems. */
const REACH = 3;
/** How quickly that lens follows the pointer, and comes and goes (radians per second). */
const LENS_FOLLOW = 16;
const LENS_FADE = 10;
/** Two sizes of a box that differ by less than this, in CSS pixels, are the same size. */
const SAME_SIZE = 0.01;
/** Text the page wears down goes this far (of 0…1) to wear to hairlines, as its titles do. */
const WORN_BY = 0.5;
/** How quickly the ghosts of selected letters take up a stir, and lose it (a share a second). */
const STIR_FOLLOW = 9;

type Look = ReturnType<typeof createTextMaterial>;

/** A word or phrase inside a block that is set in another font, and so stays HTML. */
interface Other {
  element: HTMLElement;
  /** The middle of its first box, in the canvas's CSS pixels. */
  x: number;
  y: number;
  /** The line it stands on. */
  line: number;
  /** It is all on that line, so the loupe can move it as one piece. */
  whole: boolean;
}

interface Block {
  surface: Surface;
  element: HTMLElement;
  font: FontData;
  look: Look;
  mesh: Mesh;
  /** The lettering as last read from the page; undefined if it cannot be drawn. */
  quads: Quads | undefined;
  others: Other[];
  fontSize: number;
  /** The colour the pointer tints the letters, as CSS writes it. */
  tint: string;
  /** The page changed: read the block again before drawing it. */
  stale: boolean;
  /** The canvas's size when the block was last read. */
  width: number;
  height: number;
  /** On or near the screen. */
  near: boolean;
  /** When each line starts to arrive (see arrival.ts), and each letter of it. */
  starts: number[];
  born: BufferAttribute | undefined;
  /** Every letter is there, as in the HTML. */
  arrived: boolean;
  /** No line of it starts before this time: text that arrives after something else. */
  after: number;
  /** The pointer's lens, in the canvas's CSS pixels. */
  lensX: Spring;
  lensY: Spring;
  lensStrength: Spring;
  lensPlaced: boolean;
  /** The page wears this text down as it is left (`--webgl-wear`, 0…1), and how far it has. */
  wears: boolean;
  wear: number;
  /** The canvas draws the text, and the HTML's own letters are not painted. */
  owned: boolean;
  /** Where each letter drawn is in the page's text, and which of them are selected. */
  sources: Source[];
  picks: Picks | undefined;
  picked: BufferAttribute | undefined;
  /** The page's selection changed since the letters were last compared with it. */
  unpicked: boolean;
  /** Some of it is selected, on a page that marks a selection the plain way: it stays HTML. */
  marked: boolean;
  /** When the selection in this block last changed, and how much its ghosts move (0…1). */
  stirredAt: number;
  stir: number;
}

export async function create(stage: Stage): Promise<SceneInstance> {
  const effects = textEffects(window.location.search);
  const touched = effects.touches.size > 0;
  // Selected letters go out of focus, unless the page marks a selection the plain way.
  const ghost = ghostOf(getComputedStyle(document.documentElement));
  // Before the web font arrives the page is set in another font's metrics.
  await document.fonts.ready;

  // The shader writes colours as CSS gives them, and edges blend as the browser's do.
  stage.renderer.outputColorSpace = LinearSRGBColorSpace;
  const scene = new Scene();
  const camera = new OrthographicCamera(0, 1, 0, 1, -1, 1);

  // One atlas and one material for each font weight the blocks are set in.
  const weights = new Map<HTMLElement, number>(
    stage.surfaces.map(({ element }) => [element, Number(getComputedStyle(element).fontWeight)]),
  );
  const looks = new Map<number, { font: FontData; look: Look; dispose: () => void }>();
  await Promise.all(
    [...new Set(weights.values())].filter(hasAtlas).map(async (weight) => {
      const { font, texture } = await loadAtlas(weight);
      const look = createTextMaterial(effects, texture, font, ghost !== undefined);
      looks.set(weight, {
        font,
        look,
        dispose() {
          look.material.dispose();
          texture.dispose();
        },
      });
    }),
  );

  const blocks = stage.surfaces.flatMap((surface): Block[] => {
    const made = looks.get(weights.get(surface.element) ?? 0);
    // A weight without an atlas: the block stays HTML.
    if (!made) return [];
    const mesh = new Mesh(new BufferGeometry(), made.look.material);
    mesh.frustumCulled = false;
    mesh.visible = false;
    scene.add(mesh);
    return [
      {
        surface,
        element: surface.element,
        font: made.font,
        look: made.look,
        mesh,
        quads: undefined,
        others: [],
        fontSize: 0,
        tint: '',
        stale: true,
        width: 0,
        height: 0,
        near: false,
        starts: [],
        born: undefined,
        arrived: true,
        after: 0,
        lensX: new Spring(LENS_FOLLOW, 1),
        lensY: new Spring(LENS_FOLLOW, 1),
        lensStrength: new Spring(LENS_FADE, 1),
        lensPlaced: false,
        wears: false,
        wear: 0,
        owned: false,
        sources: [],
        picks: undefined,
        picked: undefined,
        unpicked: false,
        marked: false,
        stirredAt: -CALM,
        stir: 0,
      },
    ];
  });

  // Build each shader now, with one letter that has yet to arrive, so that the first
  // block to be drawn does not have to wait for it.
  for (const { font, look } of looks.values()) {
    const quads = buildQuads([{ code: 0x48, x: 0, baseline: 0, size: 16 }], font);
    if (!quads) continue;
    const warm = new Mesh(
      geometryOf(quads, new Float32Array(4).fill(WAITING), new Picks(1).values),
      look.material,
    );
    warm.frustumCulled = false;
    scene.add(warm);
    await stage.renderer.compileAsync(scene, camera).catch(() => undefined);
    scene.remove(warm);
    warm.geometry.dispose();
  }

  /** The time the letters' start times are on, in seconds; it stands still while the scene sleeps. */
  let now = 0;
  /** The latest start given to any line. */
  let lastStart = SEEN;
  /** The pointer in the window, in CSS pixels. */
  let pointer: { x: number; y: number } | undefined;
  /** It moved since the last frame. */
  let pointerMoved = false;
  /** The page may have worn a block further: look again for this many frames. */
  let wearChecks = 0;
  const tintOf = new Color();

  /** Whether the HTML's own letters are painted (false while the canvas draws them). */
  function own(block: Block, owned: boolean) {
    if (block.owned === owned) return;
    block.owned = owned;
    if (owned) block.element.dataset.webglText = '';
    else delete block.element.dataset.webglText;
  }

  /** Puts the words that stay HTML back as the page set them. */
  function restOthers(block: Block) {
    for (const { element } of block.others) {
      element.style.removeProperty('opacity');
      element.style.removeProperty('position');
      element.style.removeProperty('left');
      element.style.removeProperty('top');
    }
  }

  /** Gives each letter its start time, from its line's. */
  function writeStarts(block: Block) {
    const { quads, born } = block;
    if (!quads || !born) return;
    for (const [index, line] of quads.lines.entries()) {
      const start = block.starts[index] ?? SEEN;
      for (let letter = line.first; letter < line.first + line.count; letter++) {
        const x = quads.anchors[letter * 8] ?? 0;
        const value = letterStart(start, x, quads.left, quads.right);
        for (let corner = 0; corner < 4; corner++) born.setX(letter * 4 + corner, value);
      }
    }
    born.needsUpdate = true;
  }

  /**
   * Compares a block's letters with the page's selection.
   *
   * @param from Where the change spreads from, in the canvas's CSS pixels; undefined to
   *   set the letters at once, with nothing to see of the change.
   */
  function choose(block: Block, from?: { x: number; y: number }) {
    block.unpicked = false;
    const { picks, picked, quads } = block;
    if (!ghost || !picks || !picked || !quads) return;
    const changed = picks.aim(
      chosenLetters(block.sources, document.getSelection()),
      now,
      from &&
        ((letter) =>
          waveDelay(
            Math.hypot(
              (quads.anchors[letter * 8] ?? 0) - from.x,
              (quads.anchors[letter * 8 + 1] ?? 0) - from.y,
            ),
            block.fontSize,
          )),
    );
    if (!changed) return;
    picked.needsUpdate = true;
    block.stirredAt = now;
  }

  /** Reads a block from the page. */
  function measure(block: Block) {
    const first = block.quads === undefined && block.starts.length === 0;
    // Lines that had not started keep waiting; a block part-way in is simply there.
    const waiting =
      !first && block.starts.length > 0 && block.starts.every((start) => start === WAITING);
    block.stale = false;
    restOthers(block);
    const { element, surface, font } = block;
    const style = getComputedStyle(element);
    block.fontSize = Number.parseFloat(style.fontSize);
    block.wears = style.getPropertyValue('--webgl-wear') !== '';
    const box = surface.canvas.getBoundingClientRect();
    block.width = box.width;
    block.height = box.height;
    const ratio = stage.pixelRatio;
    // The canvas starts on a device pixel; the page's positions are measured from there.
    const origin = paintedOrigin(surface.canvas, ratio) ?? { x: 0, y: 0 };
    const reading =
      box.width > 0 && block.fontSize >= MIN_SIZE
        ? readPlacements(element, font.ascender, origin, ratio)
        : undefined;
    const quads = reading?.placements.length ? buildQuads(reading.placements, font) : undefined;
    block.quads = quads;
    block.mesh.geometry.dispose();
    block.born = undefined;
    block.others = [];
    block.sources = [];
    block.picks = undefined;
    block.picked = undefined;
    if (!quads || !reading) {
      block.mesh.geometry = new BufferGeometry();
      block.starts = [];
      block.arrived = true;
      own(block, false);
      return;
    }
    const height = window.innerHeight;
    // Text the page asked to have arrive as it opens, and still withholds (webgl.css):
    // nobody has seen it yet, so it arrives although it is on the screen.
    // The attribute may say how many seconds later than the scene: after something else.
    const unseen = first && 'webglArrives' in element.dataset && !isPainted(style);
    if (unseen) block.after = now + (Number(element.dataset.webglArrives) || 0);
    block.starts = quads.lines.map((line) => {
      if (!effects.arrival) return SEEN;
      if (unseen) return WAITING;
      if (first) return box.top + line.baseline - block.fontSize < height ? SEEN : WAITING;
      return waiting ? WAITING : SEEN;
    });
    const born = new Float32Array(quads.orders.length);
    block.sources = reading.sources.filter((_, index) =>
      isDrawn(reading.placements[index]?.code ?? 0x20),
    );
    block.picks = new Picks(block.sources.length);
    block.mesh.geometry = geometryOf(quads, born, block.picks.values);
    const attribute = block.mesh.geometry.getAttribute('born');
    block.born = attribute instanceof BufferAttribute ? attribute : undefined;
    const picked = block.mesh.geometry.getAttribute('picked');
    block.picked = picked instanceof BufferAttribute ? picked : undefined;
    // What is selected stays so through a new layout.
    choose(block);
    writeStarts(block);
    block.arrived = allArrived(block.starts, now);
    block.others = reading.others.flatMap((other): Other[] => {
      const rects = other.getClientRects();
      const rect = rects[0];
      if (!rect) return [];
      const y = rect.top + rect.height / 2 - origin.y;
      const line = quads.lines.reduce(
        (best, candidate, index) =>
          Math.abs(candidate.baseline - y) < Math.abs((quads.lines[best]?.baseline ?? 0) - y)
            ? index
            : best,
        0,
      );
      other.dataset.webglKept = '';
      return [
        {
          element: other,
          x: rect.left + rect.width / 2 - origin.x,
          y,
          line,
          whole: rects.length === 1,
        },
      ];
    });
    // The colour the letters are tinted: the page's acid, or its ink where they are acid.
    const acid = style.getPropertyValue('--acid').trim();
    const inked = style.getPropertyValue('--ink').trim();
    block.look.ink.value.setStyle(style.color, LinearSRGBColorSpace);
    tintOf.setStyle(acid || style.color, LinearSRGBColorSpace);
    const isAcid =
      Math.abs(tintOf.r - block.look.ink.value.r) +
        Math.abs(tintOf.g - block.look.ink.value.g) +
        Math.abs(tintOf.b - block.look.ink.value.b) <
      0.05;
    block.tint = (isAcid ? inked : acid) || style.color;
    own(block, !block.arrived);
    showOthers(block);
  }

  /** Brings the words that stay HTML in with the letters around them. */
  function showOthers(block: Block) {
    const { quads } = block;
    if (!quads) return;
    for (const other of block.others) {
      const start = letterStart(block.starts[other.line] ?? SEEN, other.x, quads.left, quads.right);
      const share = progress(start, now);
      if (share >= 1) other.element.style.removeProperty('opacity');
      else other.element.style.opacity = String(share * share);
    }
  }

  /** Moves the words that stay HTML aside as the loupe moves the letters around them. */
  function shiftOthers(block: Block) {
    const strength = Math.max(0, block.lensStrength.value) * tuned('swell');
    const reach = block.fontSize * REACH;
    for (const other of block.others) {
      // A phrase that runs over several lines would move as one, far from the pointer too.
      if (!other.whole) continue;
      const awayX = other.x - block.lensX.value;
      const awayY = other.y - block.lensY.value;
      const more = spread(Math.hypot(awayX, awayY), reach, strength) - 1;
      if (more < 0.001) {
        other.element.style.removeProperty('position');
        other.element.style.removeProperty('left');
        other.element.style.removeProperty('top');
        continue;
      }
      other.element.style.position = 'relative';
      other.element.style.left = `${(awayX * more).toFixed(2)}px`;
      other.element.style.top = `${(awayY * more).toFixed(2)}px`;
    }
  }

  /** Draws a block into its canvas, which shows it. */
  function draw(block: Block) {
    const { look, surface, element } = block;
    const style = getComputedStyle(element);
    look.ink.value.setStyle(style.color, LinearSRGBColorSpace);
    look.tint.value.setStyle(block.tint, LinearSRGBColorSpace);
    look.size.value = block.fontSize * stage.pixelRatio;
    look.em.value = block.fontSize;
    look.now.value = now;
    look.grow.value = paintedGrowth(navigator.userAgent, look.size.value);
    look.wear.value = block.wear;
    look.reach.value = block.fontSize * REACH;
    if (ghost && look.ghost) {
      look.ghost.tone.value.setStyle(ghost.colour, LinearSRGBColorSpace);
      look.ghost.sheer.value = ghost.opacity;
      look.ghost.stir.value = block.stir;
    }
    look.lens.value.set(
      block.lensX.value,
      block.lensY.value,
      // As strong as the page says (`swell` in src/lib/effects.ts).
      Math.max(0, block.lensStrength.value) * tuned('swell'),
    );
    // In CSS pixels, by the whole device pixels the canvas has: its size in CSS pixels
    // is a fraction off, which would slide the letters down a tall block.
    camera.right = surface.columns / stage.pixelRatio;
    camera.bottom = surface.rows / stage.pixelRatio;
    camera.updateProjectionMatrix();
    block.mesh.visible = true;
    surface.render(scene, camera);
    block.mesh.visible = false;
  }

  /** Back to the page's own text, with the pointer's effects at rest. */
  function rest(block: Block) {
    block.surface.hide();
    block.lensStrength.value = 0;
    block.lensStrength.velocity = 0;
    block.lensPlaced = false;
    for (const { element } of block.others) {
      element.style.removeProperty('position');
      element.style.removeProperty('left');
      element.style.removeProperty('top');
    }
    own(block, !block.arrived);
  }

  // Only blocks on or near the screen are followed and hold a drawing buffer.
  const byElement = new Map<Element, Block>(blocks.map((block) => [block.element, block]));
  const nearness = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const block = byElement.get(entry.target);
        if (!block) continue;
        block.near = entry.isIntersecting;
        if (block.near) continue;
        // Out of sight, lines that had started are simply there.
        if (block.starts.some((start) => start !== WAITING && start !== SEEN)) {
          block.starts = block.starts.map((start) => (start === WAITING ? WAITING : SEEN));
          writeStarts(block);
          block.arrived = allArrived(block.starts, now);
          showOthers(block);
        }
        rest(block);
        block.surface.release();
      }
      stage.wake();
    },
    { rootMargin: '20% 0%' },
  );

  // Every block is read once at the start: what is already on the screen is there, and
  // what lies below waits to arrive.
  for (const block of blocks) {
    measure(block);
    nearness.observe(block.element);
  }

  const wake = () => stage.wake();
  // The page wears a text down as it scrolls, a frame after the scroll itself.
  const onScroll = () => {
    wearChecks = 2;
    stage.wake();
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  // Behind a gate nothing moves: the scene sleeps until the gate opens.
  document.addEventListener(GATE_OPENS, wake);
  const reselect = () => {
    const selection = document.getSelection();
    for (const block of blocks) {
      block.unpicked = true;
      // The page's own marking lies under the canvas, and its letters would hide in it.
      block.marked =
        !ghost &&
        selection !== null &&
        !selection.isCollapsed &&
        selection.containsNode(block.element, true);
    }
    stage.wake();
  };
  document.addEventListener('selectionchange', reselect);
  if (touched || ghost) {
    stage.onPointer((sample) => {
      const usable = sample.inside && sample.type !== 'touch';
      pointer = usable ? { x: sample.clientX, y: sample.clientY } : undefined;
      pointerMoved = true;
      stage.wake();
    });
  }

  return {
    resize() {
      // The page's width sets every font size: read each block again when it is next near.
      for (const block of blocks) block.stale = true;
    },
    frame(delta) {
      now += delta;
      const height = window.innerHeight;
      // A page that opens behind a gate (src/scripts/gate.ts): what arrives as the page
      // opens counts its wait from when the gate does.
      const held = gateHolds(document.documentElement.dataset.gate);
      let showing = false;
      let moving = false;
      for (const block of blocks) {
        if (!block.near) continue;
        let box = block.surface.canvas.getBoundingClientRect();
        // A block whose box changed was laid out afresh.
        if (block.stale || resized(box, block)) {
          measure(block);
          box = block.surface.canvas.getBoundingClientRect();
        }
        const { quads } = block;
        if (!quads) continue;
        // The pointer within reach of the lettering, in the canvas's CSS pixels.
        const reach = block.fontSize * REACH * 0.5;
        const local = pointer && { x: pointer.x - box.left, y: pointer.y - box.top };
        const near =
          !block.marked &&
          local &&
          local.x > quads.left - reach &&
          local.x < quads.right + reach &&
          local.y > quads.top - reach &&
          local.y < quads.bottom + reach
            ? local
            : undefined;

        // A selection spreads from the pointer, or else from the middle of the window.
        if (block.unpicked) {
          choose(block, local ?? { x: box.width / 2, y: height / 2 - box.top });
        }
        const ghosted = block.picks?.some(now) ?? false;
        if (ghosted) {
          // The pointer stirs the ghosts it passes through.
          if (near && pointerMoved) block.stirredAt = now;
          const stir = stirred(now - block.stirredAt);
          block.stir += (stir - block.stir) * Math.min(1, delta * STIR_FOLLOW);
          if (stir === 0 && block.stir < 0.003) block.stir = 0;
          if (block.stir > 0 || stir > 0 || block.picks?.turning(now)) moving = true;
        } else {
          block.stir = 0;
        }

        if (held && !block.arrived && 'webglArrives' in block.element.dataset) {
          block.after = now + (Number(block.element.dataset.webglArrives) || 0);
        }
        if (!block.arrived && now < block.after) {
          // Its turn has yet to come.
          if (!held) moving = true;
        } else if (!block.arrived) {
          const waiting = block.starts.filter((start) => start === WAITING).length;
          lastStart = startLines(
            block.starts,
            quads.lines.map((line) => box.top + line.baseline),
            height,
            now,
            lastStart,
          );
          // A line started, or scrolled past unseen.
          if (block.starts.filter((start) => start === WAITING).length !== waiting) {
            writeStarts(block);
          }
          block.arrived = allArrived(block.starts, now);
          showOthers(block);
          if (block.starts.some((start) => start !== WAITING) && !block.arrived) moving = true;
        }

        let lensed = false;
        if (touched) {
          if (near) {
            if (!block.lensPlaced) {
              block.lensX.value = near.x;
              block.lensY.value = near.y;
              block.lensX.velocity = 0;
              block.lensY.velocity = 0;
              block.lensPlaced = true;
            }
            block.lensX.step(near.x, delta);
            block.lensY.step(near.y, delta);
          }
          block.lensStrength.step(near ? 1 : 0, delta);
          const still =
            block.lensStrength.settle(near ? 1 : 0, 0.004, 0.02) &&
            (!near || (block.lensX.settle(near.x, 0.1, 2) && block.lensY.settle(near.y, 0.1, 2)));
          if (block.lensStrength.value === 0) block.lensPlaced = false;
          lensed = block.lensStrength.value > 0;
          if (!still) moving = true;
          if (effects.touches.has('loupe')) shiftOthers(block);
        }

        if (block.wears) {
          const wear = getComputedStyle(block.element).getPropertyValue('--webgl-wear');
          block.wear = Math.min(1, Math.max(0, (Number.parseFloat(wear) || 0) / WORN_BY));
          if (wearChecks > 0) moving = true;
        }

        // Something only the canvas can show: letters part-way in, worn letters, the
        // lens, or selected letters out of focus.
        const started = block.starts.some((start) => start !== WAITING);
        const changed = lensed || ghosted || block.wear > 0;
        own(block, !block.arrived || changed);
        if ((!block.arrived && started) || changed) {
          draw(block);
          showing = true;
        } else {
          block.surface.hide();
        }
      }
      pointerMoved = false;
      wearChecks = Math.max(0, wearChecks - 1);
      if (showing) stage.host.dataset.webglActive = '';
      else delete stage.host.dataset.webglActive;
      return moving;
    },
    dispose() {
      window.removeEventListener('scroll', onScroll);
      document.removeEventListener(GATE_OPENS, wake);
      document.removeEventListener('selectionchange', reselect);
      nearness.disconnect();
      delete stage.host.dataset.webglActive;
      for (const block of blocks) {
        block.surface.hide();
        block.arrived = true;
        own(block, false);
        restOthers(block);
        for (const { element } of block.others) delete element.dataset.webglKept;
        block.mesh.geometry.dispose();
      }
      for (const look of looks.values()) look.dispose();
    },
  };
}

/**
 * Whether a block's box is another size than when it was read. A box that a transform
 * moves (the scroll's parallax) is reported a rounding error larger or smaller from one
 * frame to the next, which is no change.
 */
function resized(box: DOMRect, read: { width: number; height: number }): boolean {
  return (
    Math.abs(box.width - read.width) > SAME_SIZE || Math.abs(box.height - read.height) > SAME_SIZE
  );
}

/**
 * The geometry that draws `quads`, with each letter's start time in `born` and how far
 * it is out of focus for a selection in `picked` (see picks.ts).
 */
function geometryOf(quads: Quads, born: Float32Array, picked: Float32Array): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(quads.positions, 3));
  geometry.setAttribute('uv', new BufferAttribute(quads.uvs, 2));
  geometry.setAttribute('anchor', new BufferAttribute(quads.anchors, 2));
  geometry.setAttribute('born', new BufferAttribute(born, 1));
  geometry.setAttribute('picked', new BufferAttribute(picked, 3));
  geometry.setIndex(new BufferAttribute(quads.indices, 1));
  return geometry;
}
