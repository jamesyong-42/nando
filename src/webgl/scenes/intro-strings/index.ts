/**
 * The five acid rules of the opening spread become strings that the pointer can
 * pluck. They are struck one after another as the page opens, and they lag behind the
 * page when it starts to scroll. At rest the canvas is empty and the HTML rules show.
 * While a string moves, the scene draws all five, on exactly the device pixels and in
 * the colour and opacity the browser uses for the rules, so the swap either way is
 * invisible.
 */
import { abs, attribute, clamp, uniform } from 'three/tsl';
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  DynamicDrawUsage,
  Mesh,
  MeshBasicNodeMaterial,
  OrthographicCamera,
  Scene,
} from 'three/webgpu';
import { GATE_OPENS, gateHolds } from '../../../scripts/lib/gate';
import { announcePluck, scrollPush } from '../../../scripts/lib/pluck';
import { snapToPixels } from '../../pixels';
import type { PointerSample, SceneInstance, Stage } from '../../types';
import { StringField } from './simulation';

/** Points along each string. */
const POINTS = 161;
/** Extra ribbon width around each line for anti-aliasing, in device pixels. */
const FEATHER = 1.5;
/** Pointer speed (px/s) → string velocity (px/s), and its limit. */
const PLUCK_GAIN = 0.3;
const PLUCK_LIMIT = 600;
/**
 * The opening: each string is struck this long after the one above (seconds), at these
 * places along it, this hard (px/s). Only on a page that opens at its top.
 */
const OPENING_GAP = 0.13;
const OPENING_PLACES = [0.3, 0.64, 0.42, 0.72, 0.36];
const OPENING_STRENGTH = 420;
/**
 * …and not before the spread's lettering starts to arrive, which its own scene sees to
 * (titles), unless that takes longer than this (seconds).
 */
const LETTERING = '.intro-type > .webgl-scene';
const OPENING_WAIT = 2.5;
/**
 * Scrolling: a change in the page's speed (px/s) pushes every string along its whole
 * length by this share of it, and no harder than the limit (px/s).
 */
const SCROLL_GAIN = 0.07;
const SCROLL_LIMIT = 260;
const SCROLL_SPREAD = 0.3;
/** A scroll that has not moved for this long (ms) has stopped. */
const SCROLL_STOPPED = 90;

interface Rule {
  /** Centre line, relative to the host (CSS px). */
  y: number;
  left: number;
  width: number;
  halfThickness: number;
}

export function create(stage: Stage): SceneInstance {
  const elements = stage.targets;
  const [first] = elements;
  if (!first) throw new Error('intro-strings needs the rule elements as targets');
  // Named after the guard, so closures below see an HTMLElement, not `| undefined`.
  const reference: HTMLElement = first;

  const scene = new Scene();
  const camera = new OrthographicCamera(0, 1, 0, -1, -1, 1);
  const field = new StringField(elements.length, POINTS);
  let rules: Rule[] = [];

  // Colour and opacity come from CSS, so prefers-contrast applies here too.
  const color = uniform(new Color());
  const opacity = uniform(1);
  const pixelRatio = uniform(1);
  function readStyle() {
    const style = getComputedStyle(reference);
    color.value.setStyle(style.backgroundColor);
    opacity.value = Number(style.opacity);
  }

  // One ribbon per string: two vertices per point, offset along the normal.
  const vertices = elements.length * POINTS * 2;
  const positions = new BufferAttribute(new Float32Array(vertices * 3), 3);
  positions.setUsage(DynamicDrawUsage);
  const edges = new BufferAttribute(new Float32Array(vertices), 1);
  const halfWidths = new BufferAttribute(new Float32Array(vertices), 1);
  const indices: number[] = [];
  for (let s = 0; s < elements.length; s++) {
    for (let i = 0; i < POINTS - 1; i++) {
      const a = (s * POINTS + i) * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', positions);
  geometry.setAttribute('edge', edges);
  geometry.setAttribute('halfWidth', halfWidths);
  geometry.setIndex(indices);

  // Analytic anti-aliasing: `edge` is the signed distance from the centre line in CSS
  // px. Lines span whole device pixels (see measure), so a still string covers each
  // pixel fully or not at all, like the HTML rule; a moving one keeps smooth edges.
  const edge = attribute<'float'>('edge');
  const half = attribute<'float'>('halfWidth');
  const coverage = clamp(half.sub(abs(edge)).mul(pixelRatio).add(0.5), 0, 1);
  const material = new MeshBasicNodeMaterial({
    transparent: true,
    depthTest: false,
    depthWrite: false,
    side: DoubleSide,
  });
  material.colorNode = color;
  material.opacityNode = coverage.mul(opacity);
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  scene.add(mesh);

  function measure() {
    const ratio = stage.pixelRatio;
    const host = stage.host.getBoundingClientRect();
    // The canvas starts on the device pixel its box snaps to; so does each rule.
    const originX = snapToPixels(host.left, host.width, ratio).start;
    const originY = snapToPixels(host.top, host.height, ratio).start;
    rules = elements.map((element) => {
      const rect = element.getBoundingClientRect();
      const rows = snapToPixels(rect.top, rect.height, ratio);
      const columns = snapToPixels(rect.left, rect.width, ratio);
      return {
        y: (rows.start - originY + rows.length / 2) / ratio,
        left: (columns.start - originX) / ratio,
        width: columns.length / ratio,
        halfThickness: rows.length / 2 / ratio,
      };
    });
    const feather = FEATHER / stage.pixelRatio;
    for (const [s, rule] of rules.entries()) {
      for (let i = 0; i < POINTS; i++) {
        const v = (s * POINTS + i) * 2;
        const outer = rule.halfThickness + feather;
        edges.setX(v, outer);
        edges.setX(v + 1, -outer);
        halfWidths.setX(v, rule.halfThickness);
        halfWidths.setX(v + 1, rule.halfThickness);
      }
    }
    edges.needsUpdate = true;
    halfWidths.needsUpdate = true;
  }

  function layOut() {
    const feather = FEATHER / stage.pixelRatio;
    for (const [s, rule] of rules.entries()) {
      const step = rule.width / (POINTS - 1);
      const outer = rule.halfThickness + feather;
      for (let i = 0; i < POINTS; i++) {
        const x = rule.left + i * step;
        const y = rule.y + field.offset(s, i);
        // Offset along the normal, so slopes keep the same thickness.
        const before = field.offset(s, Math.max(0, i - 1));
        const after = field.offset(s, Math.min(POINTS - 1, i + 1));
        const tx = step * (i === 0 || i === POINTS - 1 ? 1 : 2);
        const ty = after - before;
        const length = Math.hypot(tx, ty);
        const nx = (-ty / length) * outer;
        const ny = (tx / length) * outer;
        const v = (s * POINTS + i) * 2;
        // World space is y-up: world y = −(CSS y).
        positions.setXYZ(v, x + nx, -(y + ny), 0);
        positions.setXYZ(v + 1, x - nx, -(y - ny), 0);
      }
    }
    positions.needsUpdate = true;
  }

  /** Sets a string moving, and the canvas drawing. */
  function pluck(string: number, along: number, strength: number) {
    field.pluck(string, along, strength);
    stage.host.dataset.webglActive = '';
    stage.wake();
    announcePluck({
      string,
      strings: elements.length,
      along,
      strength: Math.min(1, Math.abs(strength) / PLUCK_LIMIT),
    });
  }

  // As the page opens, the strings are struck from the top one down, as the lettering
  // starts to arrive (or does not, and the page shows it).
  const lettering = document.querySelector<HTMLElement>(LETTERING);
  const letteringStarted = () =>
    !lettering || ['running', 'off', 'failed'].includes(lettering.dataset.webglState ?? '');
  let age = 0;
  /** When the first string is struck; undefined until the lettering has started. */
  let struckFrom: number | undefined;
  const opening =
    window.scrollY < 1
      ? elements.map((_, s) => ({
          at: s * OPENING_GAP,
          string: s,
          along: OPENING_PLACES[s % OPENING_PLACES.length] ?? 0.5,
          strength: (s % 2 === 0 ? 1 : -1) * OPENING_STRENGTH,
        }))
      : [];

  // The page's speed, from one scroll event to the next; the strings feel its changes.
  let scroll = { top: window.scrollY, time: performance.now(), speed: 0 };
  function push(speed: number) {
    const strength = scrollPush(scroll.speed, speed, SCROLL_GAIN, SCROLL_LIMIT);
    scroll.speed = speed;
    if (Math.abs(strength) < 1) return;
    // Only strings on the screen: pushed out of sight, they would not move until seen.
    const box = stage.host.getBoundingClientRect();
    if (box.bottom < 0 || box.top > window.innerHeight) return;
    for (let s = 0; s < elements.length; s++) field.pluck(s, 0.5, strength, SCROLL_SPREAD);
    stage.host.dataset.webglActive = '';
    stage.wake();
  }
  const onScroll = () => {
    const now = performance.now();
    const top = window.scrollY;
    const elapsed = now - scroll.time;
    // After a pause the page starts from rest.
    if (elapsed > SCROLL_STOPPED) scroll.speed = 0;
    const speed = ((top - scroll.top) / Math.max(8, Math.min(elapsed, SCROLL_STOPPED))) * 1000;
    scroll = { top, time: now, speed: scroll.speed };
    push(speed);
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  const onGateOpens = () => stage.wake();
  document.addEventListener(GATE_OPENS, onGateOpens);

  // Crossing a string plucks it in the pointer's direction, harder when faster.
  let previous: PointerSample | undefined;
  stage.onPointer((pointer) => {
    if (!pointer.inside || pointer.type === 'touch') {
      previous = undefined;
      return;
    }
    if (previous && previous.y !== pointer.y) {
      const seconds = Math.max(1, pointer.time - previous.time) / 1000;
      const speed = (pointer.y - previous.y) / seconds;
      const strength = Math.max(-PLUCK_LIMIT, Math.min(PLUCK_LIMIT, speed * PLUCK_GAIN));
      for (const [s, rule] of rules.entries()) {
        if ((previous.y - rule.y) * (pointer.y - rule.y) > 0) continue;
        const crossing = (rule.y - previous.y) / (pointer.y - previous.y);
        const x = previous.x + (pointer.x - previous.x) * crossing;
        const along = (x - rule.left) / rule.width;
        if (along <= 0 || along >= 1) continue;
        pluck(s, along, strength);
      }
    }
    previous = pointer;
  });

  const contrast = matchMedia('(prefers-contrast: more)');
  const onContrastChange = () => {
    readStyle();
    stage.wake();
  };
  contrast.addEventListener('change', onContrastChange);

  return {
    resize(width, height) {
      camera.left = 0;
      camera.right = width;
      camera.top = 0;
      camera.bottom = -height;
      camera.updateProjectionMatrix();
      pixelRatio.value = stage.pixelRatio;
      readStyle();
      measure();
    },
    frame(delta) {
      age += delta;
      // Behind a gate (src/scripts/gate.ts) the page has yet to open: its bar strikes
      // the first string as it lands.
      const held = gateHolds(document.documentElement.dataset.gate);
      if (struckFrom === undefined && !held && (letteringStarted() || age > OPENING_WAIT)) {
        struckFrom = age;
      }
      while (struckFrom !== undefined && opening[0] && struckFrom + opening[0].at <= age) {
        const struck = opening.shift();
        if (struck) pluck(struck.string, struck.along, struck.strength);
      }
      // The page has stopped: the strings swing on.
      if (scroll.speed !== 0 && performance.now() - scroll.time > SCROLL_STOPPED) push(0);
      field.step(delta);
      // At rest the canvas is cleared and the HTML rules show again (see webgl.css).
      mesh.visible = !field.settled;
      if (mesh.visible) layOut();
      stage.renderer.render(scene, camera);
      if (field.settled) delete stage.host.dataset.webglActive;
      // Behind a gate the strings wait asleep: its opening wakes them.
      return !field.settled || (opening.length > 0 && !held) || scroll.speed !== 0;
    },
    dispose() {
      window.removeEventListener('scroll', onScroll);
      document.removeEventListener(GATE_OPENS, onGateOpens);
      contrast.removeEventListener('change', onContrastChange);
      geometry.dispose();
      material.dispose();
    },
  };
}
