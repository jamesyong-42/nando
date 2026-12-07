import type { SceneModule } from './types';

/**
 * Every WebGL scene, by the name used in `<WebGLScene scene="…">`. Each entry is a
 * dynamic import, so three.js and the scene load only on pages that use them.
 */
export const scenes = {
  'intro-strings': () => import('./scenes/intro-strings'),
  'lens-frame': () => import('./scenes/lens-frame'),
  'media-cards': () => import('./scenes/media-cards'),
  text: () => import('./scenes/text'),
  titles: () => import('./scenes/titles'),
  wash: () => import('./scenes/wash'),
} satisfies Record<string, () => Promise<SceneModule>>;

export type SceneName = keyof typeof scenes;

export function isSceneName(name: string | undefined): name is SceneName {
  return name !== undefined && Object.hasOwn(scenes, name);
}
