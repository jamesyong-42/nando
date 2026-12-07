/**
 * Titles redrawn from a distance-field atlas of their font. The HTML title stays in
 * place and does the layout; this scene reads where each character landed and draws the
 * same lettering, so it can do what HTML lettering cannot (see effects.ts): arrive and
 * leave letter by letter, open into outlines around the pointer, give way to its pull.
 * The canvas shows only while it draws something of that kind.
 */
import {
  BufferAttribute,
  BufferGeometry,
  LinearSRGBColorSpace,
  Mesh,
  OrthographicCamera,
  Scene,
} from 'three/webgpu';
import { Spring } from '../../../scripts/lib/spring';
import type { SceneInstance, Stage } from '../../types';
import { Drag, DRAG_REACH } from '../media-cards/drag';
import { loadAtlas } from '../lettering/atlas';
import { titleEffects } from './effects';
import { buildQuads, type Quads } from '../lettering/layout';
import { createTitleMaterial } from './material';
import { paintedOrigin, readPlacements } from '../lettering/read';
import { paintedGrowth } from '../lettering/weight';

/** Lettering smooths its own edges. */
export const flat = true;

/** How long a title takes to arrive and to leave, in seconds. */
const ARRIVE = 0.75;
const LEAVE = 0.35;
/** Hollow, thin: how far around the pointer the letters change, in ems. */
const LENS_REACH = 1.2;
/** …how quickly that lens follows the pointer and comes and goes (radians per second). */
const LENS_FOLLOW = 18;
const LENS_FADE = 11;
/** Drag: the letters give way as a frame this many ems across would (see drag.ts). */
const DRAG_SIDE = 3;

export async function create(stage: Stage): Promise<SceneInstance> {
  // The title is the target, or else the element the scene sits in.
  const element = stage.targets[0] ?? stage.host.parentElement;
  if (!element) throw new Error('titles needs a title');
  const title = element;
  const effects = titleEffects(window.location.search);
  const growth = paintedGrowth(navigator.userAgent);
  // Before the web font arrives the page is set in another font's metrics.
  await document.fonts.ready;
  const { font, texture } = await loadAtlas(Number(getComputedStyle(title).fontWeight));

  // The shader writes the colour as CSS gives it, and edges blend as the browser's do.
  stage.renderer.outputColorSpace = LinearSRGBColorSpace;
  const look = createTitleMaterial(effects, texture, font);
  const scene = new Scene();
  const camera = new OrthographicCamera(0, 1, 0, 1, -1, 1);
  const mesh = new Mesh(new BufferGeometry(), look.material);
  mesh.frustumCulled = false;
  scene.add(mesh);

  const lensed = effects.has('hollow') || effects.has('thin');
  const drag = effects.has('drag') ? new Drag() : undefined;
  const lensX = new Spring(LENS_FOLLOW, 1);
  const lensY = new Spring(LENS_FOLLOW, 1);
  const lensStrength = new Spring(LENS_FADE, 1);

  /** The lettering as last read from the page; undefined if it cannot be drawn. */
  let quads: Quads | undefined;
  let fontSize = 1;
  /** The page changed: read it again before drawing. */
  let stale = true;
  /** Whether the page shows the title, and how much of it has arrived (0…1). */
  let shown = false;
  let show = 0;
  /** The pointer over the canvas, in its CSS pixels, now and at the last frame. */
  let pointer: { x: number; y: number } | undefined;
  let lastPointer: { x: number; y: number } | undefined;
  let lensPlaced = false;
  let text = '';

  /** Gives the mesh these letters to draw. */
  function letter(drawn: Quads | undefined) {
    mesh.geometry.dispose();
    const geometry = new BufferGeometry();
    if (drawn) {
      geometry.setAttribute('position', new BufferAttribute(drawn.positions, 3));
      geometry.setAttribute('uv', new BufferAttribute(drawn.uvs, 2));
      geometry.setAttribute('order', new BufferAttribute(drawn.orders, 1));
      geometry.setIndex(new BufferAttribute(drawn.indices, 1));
    }
    mesh.geometry = geometry;
  }

  // Build the shader now, with one letter that does not show (nothing has arrived
  // yet), so that the first title to come up does not have to wait for it.
  letter(buildQuads([{ code: 0x48, x: 0, baseline: 0, size: 16 }], font));
  await stage.renderer.compileAsync(scene, camera);
  stage.renderer.render(scene, camera);

  /** Reads the title from the page. Says whether the page shows it. */
  function measure(): boolean {
    stale = false;
    const style = getComputedStyle(title);
    const ratio = stage.pixelRatio;
    // The canvas starts on a device pixel; the page's positions are measured from there.
    const origin = paintedOrigin(stage.host, ratio);
    const placements = origin && readPlacements(title, font.ascender, origin, ratio)?.placements;
    quads = placements?.length ? buildQuads(placements, font) : undefined;
    letter(quads);
    fontSize = Number.parseFloat(style.fontSize);
    look.ink.value.setStyle(style.color, LinearSRGBColorSpace);
    look.size.value = fontSize * ratio;
    look.grow.value = growth;
    look.reach.value = fontSize * LENS_REACH;
    const wasShown = shown;
    // By its opacity: while the canvas draws the title, the page hides it another way.
    shown = quads !== undefined && style.opacity !== '0';
    // Another title starts its arrival afresh.
    const wording = title.textContent;
    if (wording !== text) show = 0;
    text = wording;
    if (shown && !wasShown && show === 0) {
      // The colour floods in from the pointer, or from the middle of the title.
      const from = pointer ?? {
        x: (quads?.left ?? 0) / 2 + (quads?.right ?? 0) / 2,
        y: (quads?.top ?? 0) / 2 + (quads?.bottom ?? 0) / 2,
      };
      look.source.value.set(from.x, from.y);
    }
    if (quads) {
      const { x, y } = look.source.value;
      look.span.value = Math.max(
        Math.hypot(x - quads.left, y - quads.top),
        Math.hypot(x - quads.right, y - quads.top),
        Math.hypot(x - quads.left, y - quads.bottom),
        Math.hypot(x - quads.right, y - quads.bottom),
      );
    }
    return shown;
  }

  /** True while the canvas has something to show that the HTML title cannot. */
  function setActive(active: boolean) {
    if (active) stage.host.dataset.webglActive = '';
    else delete stage.host.dataset.webglActive;
  }

  // The page shows, hides and rewrites the title; the canvas takes over in the same
  // frame, before the HTML is painted.
  const observer = new MutationObserver(() => {
    measure();
    if (shown) setActive(true);
    stage.wake();
  });
  observer.observe(title, {
    attributes: true,
    attributeFilter: ['class', 'style'],
    childList: true,
    characterData: true,
    subtree: true,
  });

  stage.onPointer((sample) => {
    pointer = sample.inside && sample.type !== 'touch' ? { x: sample.x, y: sample.y } : undefined;
    if (shown) stage.wake();
  });

  // A title that is already up when the scene starts is taken over as it is.
  if (measure()) show = 1;

  return {
    resize(width, height) {
      camera.right = width;
      camera.bottom = height;
      camera.updateProjectionMatrix();
      stale = true;
    },
    frame(delta) {
      if (stale) measure();
      const target = shown ? 1 : 0;
      show += Math.max(-delta / LEAVE, Math.min(delta / ARRIVE, target - show));
      look.show.value = show;
      let moving = show !== target;

      // The pointer counts while it is within reach of the lettering.
      const reach = fontSize * LENS_REACH;
      const near =
        shown &&
        quads !== undefined &&
        pointer !== undefined &&
        pointer.x > quads.left - reach &&
        pointer.x < quads.right + reach &&
        pointer.y > quads.top - reach &&
        pointer.y < quads.bottom + reach
          ? pointer
          : undefined;

      if (lensed) {
        if (near) {
          if (!lensPlaced) {
            lensX.value = near.x;
            lensY.value = near.y;
            lensPlaced = true;
          }
          lensX.step(near.x, delta);
          lensY.step(near.y, delta);
        }
        lensStrength.step(near ? 1 : 0, delta);
        const still =
          lensStrength.settle(near ? 1 : 0, 0.004, 0.02) &&
          (!near || (lensX.settle(near.x, 0.1, 2) && lensY.settle(near.y, 0.1, 2)));
        if (lensStrength.value === 0) lensPlaced = false;
        look.lens.value.set(lensX.value, lensY.value, Math.max(0, lensStrength.value));
        moving ||= !still;
      }

      if (drag) {
        const side = fontSize * DRAG_SIDE;
        const speedX =
          pointer && lastPointer && delta > 0 ? (pointer.x - lastPointer.x) / delta : 0;
        const speedY =
          pointer && lastPointer && delta > 0 ? (pointer.y - lastPointer.y) / delta : 0;
        const place = near && { x: near.x / stage.width, y: near.y / stage.height };
        drag.step(place, speedX, speedY, side, delta);
        look.grip.value.set(drag.x * stage.width, drag.y * stage.height);
        look.pull.value.set(drag.pullX, drag.pullY);
        look.hold.value = side * DRAG_REACH;
        moving ||= !drag.resting;
      }
      lastPointer = pointer;

      // Something only the canvas can show: a title part-way in or out, the lens, a pull.
      const engaged =
        quads !== undefined &&
        show > 0 &&
        (show < 1 || !shown || (lensed && lensStrength.value > 0) || drag?.resting === false);
      mesh.visible = engaged;
      stage.renderer.render(scene, camera);
      setActive(engaged);
      return moving;
    },
    dispose() {
      observer.disconnect();
      mesh.geometry.dispose();
      look.material.dispose();
      texture.dispose();
    },
  };
}
