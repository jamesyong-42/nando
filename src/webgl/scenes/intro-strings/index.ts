/**
 * The five acid rules of the opening spread become strings that the pointer can
 * pluck. At rest the canvas is empty and the HTML rules show. While a string moves, the
 * scene draws all five, on exactly the device pixels and in the colour and opacity the
 * browser uses for the rules, so the swap either way is invisible.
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
        field.pluck(s, along, strength);
        stage.host.dataset.webglActive = '';
        stage.wake();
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
      field.step(delta);
      // At rest the canvas is cleared and the HTML rules show again (see webgl.css).
      mesh.visible = !field.settled;
      if (mesh.visible) layOut();
      stage.renderer.render(scene, camera);
      if (field.settled) delete stage.host.dataset.webglActive;
      return !field.settled;
    },
    dispose() {
      contrast.removeEventListener('change', onContrastChange);
      geometry.dispose();
      material.dispose();
    },
  };
}
