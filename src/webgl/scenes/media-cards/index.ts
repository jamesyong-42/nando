/**
 * The featured cards while the page scrolls. Each card's poster or video is redrawn in
 * a canvas over it, with the same inner parallax the page gives it (see
 * scripts/lib/inner-parallax.ts), and flexes with the scroll speed: the middle of the
 * picture trails its edges in a soft curve, and on a fast flick red and blue part by a
 * hair along the scroll. When scrolling stops, the speed swings to rest and the page's
 * own pictures show again.
 */
import { abs, oneMinus, texture, uniform, uv, vec2, vec3 } from 'three/tsl';
import {
  LinearFilter,
  Mesh,
  MeshBasicNodeMaterial,
  MirroredRepeatWrapping,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  SRGBColorSpace,
  Texture,
  Vector2,
  VideoTexture,
  type Node,
} from 'three/webgpu';
import { readInner } from '../../../scripts/lib/inner-parallax';
import type { SceneInstance, Stage, Surface } from '../../types';
import { pageImageTexture } from '../page-image';
import { coverFit } from './cover';
import { ScrollSpeed } from './scroll-speed';

/** One canvas over each card, all drawn by one renderer (see Stage.surfaces). */
export const surfaces = true;

/** How far the middle of a picture trails its edges at full speed, in frame heights. */
const BEND = 0.022;
/**
 * How far red and blue part along the scroll at full speed, in frame heights. It grows
 * with the square of the speed: next to nothing at a reading pace, a fringe on a flick.
 */
const SPLIT = 0.003;
/** The share of full speed at which the canvases take over from the page. */
const TAKE_OVER = 0.02;
/** A longer gap between frames (asleep, off screen) is a fresh start, not a speed. */
const MAX_GAP = 0.25;

interface Card {
  surface: Surface;
  /** The link that carries the parallax properties (see scripts/motion.ts). */
  link: HTMLElement;
  poster: HTMLImageElement | null;
  video: HTMLVideoElement | null;
  posterTexture: Texture | undefined;
  /** True while the poster's pixels are being read. */
  posterPending: boolean;
  videoTexture: VideoTexture | undefined;
  visible: boolean;
}

/** Pictures are shown close to their own size, so they need no smaller copies. */
function prepare<T extends Texture>(map: T): T {
  map.colorSpace = SRGBColorSpace;
  map.generateMipmaps = false;
  map.minFilter = LinearFilter;
  // The bend reaches a little past the top or bottom of a picture; mirroring hides it.
  map.wrapT = MirroredRepeatWrapping;
  map.needsUpdate = true;
  return map;
}

export async function create(stage: Stage): Promise<SceneInstance> {
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const geometry = new PlaneGeometry(2, 2);
  const blank = new Texture();
  const speed = new ScrollSpeed();

  // One material draws every card: these are set to a card's values just before it is drawn.
  /** The followed scroll speed, −1…1 (see ScrollSpeed). */
  const amount = uniform(0);
  /** The page's parallax: the media is scaled about its centre, then shifted down. */
  const shift = uniform(0);
  const scale = uniform(1);
  /** The share of the picture that `object-fit: cover` shows. */
  const fit = uniform(new Vector2(1, 1));

  // Position in the frame, from its top-left corner.
  const frame = vec2(uv().x, oneMinus(uv().y));
  // The picture as the page shows it: undo the parallax transform.
  const media = frame
    .sub(vec2(0.5, shift.add(0.5)))
    .div(scale)
    .add(0.5);
  // Scrolling down moves the page up; the middle of the picture stays behind.
  const across = media.x.sub(0.5).mul(2);
  const bend = amount.mul(BEND).mul(oneMinus(across.mul(across)));
  const bent = vec2(media.x, media.y.sub(bend));
  const split = vec2(0, amount.mul(abs(amount)).mul(SPLIT));
  // `object-fit: cover`, then into texture coordinates, where v runs upwards.
  const sample = (at: Node<'vec2'>) => {
    const covered = at.sub(0.5).mul(fit).add(0.5);
    return texture(blank, vec2(covered.x, oneMinus(covered.y)));
  };
  const red = sample(bent.sub(split));
  const green = sample(bent);
  const blue = sample(bent.add(split));
  const material = new MeshBasicNodeMaterial({ depthTest: false, depthWrite: false });
  material.colorNode = vec3(red.r, green.g, blue.b);
  const scene = new Scene();
  scene.add(new Mesh(geometry, material));
  // Compile now, so the first scroll does not wait for the shader.
  await stage.renderer.compileAsync(scene, camera);

  const cards = stage.surfaces.flatMap((surface): Card[] => {
    const link = surface.element.closest<HTMLElement>('.project-card');
    if (!link) return [];
    return [
      {
        surface,
        link,
        poster: surface.element.querySelector('img'),
        video: surface.element.querySelector('video'),
        posterTexture: undefined,
        posterPending: false,
        videoTexture: undefined,
        visible: false,
      },
    ];
  });

  /** The picture the page is showing: the video once it has a frame, the poster until then. */
  function currentPicture(card: Card): { map: Texture; aspect: number } | undefined {
    const { video, poster } = card;
    if (
      video?.classList.contains('ready') &&
      video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA &&
      video.videoHeight > 0
    ) {
      card.videoTexture ??= prepare(new VideoTexture(video));
      return { map: card.videoTexture, aspect: video.videoWidth / video.videoHeight };
    }
    if (card.posterTexture && poster) {
      return { map: card.posterTexture, aspect: poster.naturalWidth / poster.naturalHeight };
    }
    return undefined;
  }

  /** Reads the poster's pixels ahead of time, so the first scroll can already draw it. */
  function loadPoster(card: Card) {
    const { poster } = card;
    if (!poster || card.posterTexture || card.posterPending) return;
    card.posterPending = true;
    pageImageTexture(poster)
      .then((map) => {
        if (!card.visible) {
          map.dispose();
          return;
        }
        card.posterTexture = prepare(map);
        // Upload it now, not in the middle of the first scroll.
        stage.renderer.initTexture(card.posterTexture);
      })
      // Not loaded or not decodable: the page shows its own poster, or none.
      .catch(() => undefined)
      .finally(() => {
        card.posterPending = false;
      });
  }

  function draw(card: Card) {
    const picture = currentPicture(card);
    // Without a picture the canvas stays clear, and the page shows through.
    if (!picture) return;
    for (const lookup of [red, green, blue]) lookup.value = picture.map;
    const inner = readInner(card.link);
    shift.value = inner.shift;
    scale.value = inner.scale;
    const share = coverFit(card.surface.aspect, picture.aspect);
    fit.value.set(share.x, share.y);
    card.surface.render(scene, camera);
  }

  function freeTextures(card: Card) {
    card.posterTexture?.dispose();
    card.videoTexture?.dispose();
    card.posterTexture = undefined;
    card.videoTexture = undefined;
  }

  // Only cards on or near the screen hold a drawing buffer and textures.
  const byElement = new Map<Element, Card>(cards.map((card) => [card.surface.element, card]));
  const visibility = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const card = byElement.get(entry.target);
        if (!card) continue;
        card.visible = entry.isIntersecting;
        if (card.visible) {
          loadPoster(card);
        } else {
          card.surface.release();
          freeTextures(card);
        }
      }
    },
    { rootMargin: '15%' },
  );
  for (const card of cards) visibility.observe(card.surface.element);

  // Scrolling is this scene's input (the stage only reports it together with a pointer).
  const onScroll = () => stage.wake();
  window.addEventListener('scroll', onScroll, { passive: true });

  let active = false;
  let lastTime = performance.now();
  let lastPosition = window.scrollY;

  return {
    resize() {
      // Each surface follows its own card; the pictures are measured as they are drawn.
    },
    frame() {
      const now = performance.now();
      const seconds = (now - lastTime) / 1000;
      const position = window.scrollY;
      if (seconds > 0) {
        if (seconds < MAX_GAP) speed.step(position - lastPosition, seconds);
        lastTime = now;
        lastPosition = position;
      }

      if (Math.abs(speed.amount) > TAKE_OVER) active = true;
      else if (speed.settled) active = false;
      if (active) {
        amount.value = speed.amount;
        for (const card of cards) if (card.visible) draw(card);
        stage.host.dataset.webglActive = '';
      } else {
        delete stage.host.dataset.webglActive;
      }
      return !speed.settled;
    },
    dispose() {
      window.removeEventListener('scroll', onScroll);
      visibility.disconnect();
      delete stage.host.dataset.webglActive;
      for (const card of cards) freeTextures(card);
      material.dispose();
      geometry.dispose();
      blank.dispose();
    },
  };
}
