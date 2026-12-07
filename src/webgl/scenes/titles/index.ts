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
import { buildQuads, isDrawn, type Quads } from '../lettering/layout';
import { CALM, Picks, stirred, waveDelay } from '../lettering/picks';
import { createTitleMaterial } from './material';
import { paintedOrigin, readPlacements, type Source } from '../lettering/read';
import { chosenLetters, ghostOf } from '../lettering/selection';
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
/** How quickly the ghosts of selected letters take up a stir, and lose it (a share a second). */
const STIR_FOLLOW = 9;

export async function create(stage: Stage): Promise<SceneInstance> {
  // The title is the target, or else the element the scene sits in.
  const element = stage.targets[0] ?? stage.host.parentElement;
  if (!element) throw new Error('titles needs a title');
  const title = element;
  const effects = titleEffects(window.location.search);
  // Before the web font arrives the page is set in another font's metrics.
  await document.fonts.ready;
  const { font, texture } = await loadAtlas(Number(getComputedStyle(title).fontWeight));

  // The shader writes the colour as CSS gives it, and edges blend as the browser's do.
  stage.renderer.outputColorSpace = LinearSRGBColorSpace;
  // Selected letters go out of focus, unless the page marks a selection the plain way.
  const ghost = ghostOf(getComputedStyle(document.documentElement));
  const look = createTitleMaterial(effects, texture, font, ghost !== undefined);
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
  /** Where each letter drawn is in the page's text, and which of them are selected. */
  let sources: Source[] = [];
  let picks = new Picks(0);
  let picked: BufferAttribute | undefined;
  /** The page's selection changed since the letters were last compared with it. */
  let unpicked = false;
  /** Some of it is selected, on a page that marks a selection the plain way: it stays HTML. */
  let marked = false;
  /** The time selections are timed by, in seconds; when one last changed; how much its ghosts move. */
  let now = 0;
  let stirredAt = -CALM;
  let stir = 0;
  let pointerMoved = false;

  /** Gives the mesh these letters to draw. */
  function letter(drawn: Quads | undefined) {
    mesh.geometry.dispose();
    const geometry = new BufferGeometry();
    if (drawn) {
      geometry.setAttribute('position', new BufferAttribute(drawn.positions, 3));
      geometry.setAttribute('uv', new BufferAttribute(drawn.uvs, 2));
      geometry.setAttribute('order', new BufferAttribute(drawn.orders, 1));
      geometry.setAttribute('anchor', new BufferAttribute(drawn.anchors, 2));
      picks = new Picks(drawn.orders.length / 4);
      picked = new BufferAttribute(picks.values, 3);
      geometry.setAttribute('picked', picked);
      geometry.setIndex(new BufferAttribute(drawn.indices, 1));
    } else {
      picks = new Picks(0);
      picked = undefined;
    }
    mesh.geometry = geometry;
  }

  /**
   * Compares the letters with the page's selection.
   *
   * @param from Where the change spreads from, in the canvas's CSS pixels; undefined to
   *   set the letters at once, with nothing to see of the change.
   */
  function choose(from?: { x: number; y: number }) {
    unpicked = false;
    const drawn = quads;
    if (!ghost || !picked || !drawn || sources.length !== picks.count) return;
    const changed = picks.aim(
      chosenLetters(sources, document.getSelection()),
      now,
      from &&
        ((index) =>
          waveDelay(
            Math.hypot(
              (drawn.anchors[index * 8] ?? 0) - from.x,
              (drawn.anchors[index * 8 + 1] ?? 0) - from.y,
            ),
            fontSize,
          )),
    );
    if (!changed) return;
    picked.needsUpdate = true;
    stirredAt = now;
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
    const reading = origin && readPlacements(title, font.ascender, origin, ratio);
    const placements = reading?.placements;
    quads = placements?.length ? buildQuads(placements, font) : undefined;
    sources =
      quads && reading
        ? reading.sources.filter((_, index) => isDrawn(placements?.[index]?.code ?? 0x20))
        : [];
    letter(quads);
    fontSize = Number.parseFloat(style.fontSize);
    look.em.value = fontSize;
    if (ghost && look.ghost) {
      look.ghost.tone.value.setStyle(ghost.colour, LinearSRGBColorSpace);
      look.ghost.sheer.value = ghost.opacity;
    }
    // What is selected stays so through a new layout.
    choose();
    look.ink.value.setStyle(style.color, LinearSRGBColorSpace);
    look.size.value = fontSize * ratio;
    look.grow.value = paintedGrowth(navigator.userAgent, fontSize * ratio);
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
    pointerMoved = true;
    if (shown) stage.wake();
  });
  const reselect = () => {
    const selection = document.getSelection();
    unpicked = true;
    // The page's own marking lies under the canvas, and its letters would hide in it.
    marked =
      !ghost && selection !== null && !selection.isCollapsed && selection.containsNode(title, true);
    stage.wake();
  };
  document.addEventListener('selectionchange', reselect);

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
      now += delta;
      look.now.value = now;
      const target = shown ? 1 : 0;
      show += Math.max(-delta / LEAVE, Math.min(delta / ARRIVE, target - show));
      look.show.value = show;
      let moving = show !== target;

      // The pointer counts while it is within reach of the lettering.
      const reach = fontSize * LENS_REACH;
      const near =
        shown &&
        !marked &&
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

      // A selection spreads from the pointer, or else from the middle of the lettering.
      if (unpicked) {
        choose(
          pointer ?? {
            x: ((quads?.left ?? 0) + (quads?.right ?? 0)) / 2,
            y: ((quads?.top ?? 0) + (quads?.bottom ?? 0)) / 2,
          },
        );
      }
      const ghosted = picks.some(now);
      if (ghosted) {
        // The pointer stirs the ghosts it passes through.
        if (near && pointerMoved) stirredAt = now;
        const aim = stirred(now - stirredAt);
        stir += (aim - stir) * Math.min(1, delta * STIR_FOLLOW);
        if (aim === 0 && stir < 0.003) stir = 0;
        if (shown && (stir > 0 || aim > 0 || picks.turning(now))) moving = true;
      } else {
        stir = 0;
      }
      if (look.ghost) look.ghost.stir.value = stir;
      pointerMoved = false;

      // Something only the canvas can show: a title part-way in or out, the lens, a
      // pull, or selected letters out of focus.
      const engaged =
        quads !== undefined &&
        show > 0 &&
        (show < 1 ||
          !shown ||
          (lensed && lensStrength.value > 0) ||
          drag?.resting === false ||
          ghosted);
      mesh.visible = engaged;
      stage.renderer.render(scene, camera);
      setActive(engaged);
      return moving;
    },
    dispose() {
      observer.disconnect();
      document.removeEventListener('selectionchange', reselect);
      mesh.geometry.dispose();
      look.material.dispose();
      texture.dispose();
    },
  };
}
