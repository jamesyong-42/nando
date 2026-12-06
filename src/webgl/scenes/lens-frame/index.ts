/**
 * A lens that follows the pointer over a Playground image: barrel magnification,
 * chromatic aberration towards its rim and a thin acid-green ring. The texture is the
 * page's own <img>, mapped to exactly the region CSS shows, so nothing downloads twice.
 * Only the lens itself is drawn: everywhere else, and at rest, the <img> shows.
 */
import { length, mix, oneMinus, smoothstep, texture, uniform, uv, vec2, vec3 } from 'three/tsl';
import {
  Color,
  Mesh,
  MeshBasicNodeMaterial,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  SRGBColorSpace,
  Texture,
  Vector2,
  type Node,
} from 'three/webgpu';
import type { SceneInstance, Stage } from '../../types';

/** Lens radius, as a fraction of the frame height. */
const RADIUS = 0.3;
/** How quickly the lens follows the pointer and fades in or out, per second. */
const FOLLOW = 10;

export async function create(stage: Stage): Promise<SceneInstance> {
  const image = stage.targets[0];
  if (!(image instanceof HTMLImageElement)) throw new Error('lens-frame needs an <img> target');
  await image.decode();

  const map = new Texture(image);
  map.colorSpace = SRGBColorSpace;
  map.needsUpdate = true;

  const scene = new Scene();
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const pointer = uniform(new Vector2(0.5, 0.5));
  const strength = uniform(0);
  const aspect = uniform(1);
  // Maps frame coordinates (0…1, y up) to image coordinates, matching the CSS crop.
  const imageOffset = uniform(new Vector2(0, 0));
  const imageScale = uniform(new Vector2(1, 1));
  const acid = uniform(
    new Color(
      getComputedStyle(document.documentElement).getPropertyValue('--acid').trim() || '#eaff00',
    ),
  );

  const coord = uv();
  const toPointer = coord.sub(pointer);
  const distance = length(toPointer.mul(vec2(aspect, 1)));
  const lens = oneMinus(smoothstep(0, RADIUS, distance)).mul(strength);
  const warped = coord.sub(toPointer.mul(lens.mul(0.35)));
  const fringe = toPointer.mul(lens.mul(0.06));
  const sample = (at: Node<'vec2'>) => texture(map, imageOffset.add(at.mul(imageScale)));
  const ring = smoothstep(RADIUS - 0.008, RADIUS, distance).mul(
    oneMinus(smoothstep(RADIUS, RADIUS + 0.008, distance)),
  );
  const material = new MeshBasicNodeMaterial({ transparent: true });
  material.colorNode = mix(
    vec3(sample(warped.add(fringe)).r, sample(warped).g, sample(warped.sub(fringe)).b),
    acid,
    ring.mul(0.9),
  );
  // Opaque inside the ring, transparent outside it, and fading in and out with the lens.
  material.opacityNode = oneMinus(smoothstep(RADIUS + 0.004, RADIUS + 0.012, distance)).mul(
    strength,
  );
  const geometry = new PlaneGeometry(2, 2);
  scene.add(new Mesh(geometry, material));

  // The lens follows the pointer while it is over the frame, and keyboard focus centres it.
  const target = { x: 0.5, y: 0.5, strength: 0 };
  const frameElement = stage.host.parentElement;
  stage.onPointer((sample) => {
    const over =
      sample.inside &&
      sample.x >= 0 &&
      sample.y >= 0 &&
      sample.x <= stage.width &&
      sample.y <= stage.height;
    target.strength = over ? 1 : 0;
    if (over) {
      target.x = sample.x / stage.width;
      target.y = 1 - sample.y / stage.height;
    }
    stage.wake();
  });
  const onFocus = () => {
    Object.assign(target, { x: 0.5, y: 0.5, strength: 1 });
    stage.wake();
  };
  const onBlur = () => {
    target.strength = 0;
    stage.wake();
  };
  frameElement?.addEventListener('focus', onFocus);
  frameElement?.addEventListener('blur', onBlur);

  return {
    resize(width, height) {
      aspect.value = width / height;
      const host = stage.host.getBoundingClientRect();
      const picture = image.getBoundingClientRect();
      imageScale.value.set(host.width / picture.width, host.height / picture.height);
      imageOffset.value.set(
        (host.left - picture.left) / picture.width,
        1 - (host.bottom - picture.top) / picture.height,
      );
    },
    frame(delta) {
      const ease = 1 - Math.exp(-delta * FOLLOW);
      const p = pointer.value;
      p.x += (target.x - p.x) * ease;
      p.y += (target.y - p.y) * ease;
      strength.value += (target.strength - strength.value) * ease;
      const moving =
        Math.abs(target.strength - strength.value) > 0.002 ||
        Math.hypot(target.x - p.x, target.y - p.y) > 0.0005;
      // Settle before drawing, so a lens that has faded out leaves the canvas fully clear.
      if (!moving) strength.value = target.strength;
      stage.renderer.render(scene, camera);
      if (strength.value > 0) stage.host.dataset.webglActive = '';
      else delete stage.host.dataset.webglActive;
      return moving;
    },
    dispose() {
      frameElement?.removeEventListener('focus', onFocus);
      frameElement?.removeEventListener('blur', onBlur);
      geometry.dispose();
      material.dispose();
      map.dispose();
    },
  };
}
