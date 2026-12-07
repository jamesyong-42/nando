/**
 * Noise for the wash's shaders, in TSL: the same picture on WebGPU and WebGL 2, with no
 * texture to load.
 */
import { dot, floor, fract, mix, vec2, vec3 } from 'three/tsl';
import type { Node } from 'three/webgpu';

/**
 * Two numbers, 0…1, for a place with whole coordinates: always the same two for the
 * same place, and unrelated to its neighbours'. (Dave Hoskins's hash without sine,
 * which gives the same numbers on every GPU.)
 */
export function scatter(cell: Node<'vec2'>): Node<'vec2'> {
  const folded = fract(vec3(cell.x, cell.y, cell.x).mul(vec3(0.1031, 0.103, 0.0973)));
  const mixed = folded.add(dot(folded, vec3(folded.y, folded.z, folded.x).add(33.33)));
  return fract(vec2(mixed.x, mixed.x).add(vec2(mixed.y, mixed.z)).mul(vec2(mixed.z, mixed.y)));
}

/**
 * Smooth noise, about -0.7…0.7 (never beyond -1…1) and 0 on average, that changes over
 * one unit of `place`: gradient noise, which has no grid showing through it.
 */
export function noise(place: Node<'vec2'>): Node<'float'> {
  const cell = floor(place);
  const within = fract(place);
  // Each corner of the cell leans its own way; a point takes all four leanings, by how
  // close it is to each.
  const lean = (x: number, y: number) =>
    dot(
      scatter(cell.add(vec2(x, y)))
        .mul(2)
        .sub(1),
      within.sub(vec2(x, y)),
    );
  const ease = within
    .mul(within)
    .mul(within)
    .mul(within.mul(within.mul(6).sub(15)).add(10));
  return mix(mix(lean(0, 0), lean(1, 0), ease.x), mix(lean(0, 1), lean(1, 1), ease.x), ease.y);
}
