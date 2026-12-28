/**
 * The cards in motion: the home gallery's featured cards, and a case study's pictures
 * and loops (those ShowcasePanel marks `data-card`, see lib/cards.ts). Each card's
 * picture or video is redrawn in a canvas over it, placed exactly as the page places it
 * (inner parallax and tilt, see scripts/lib/inner-parallax.ts and scripts/lib/tilt.ts;
 * a crop, see cover.ts), with what only a shader can add:
 * - while the page scrolls, the picture flexes with the scroll speed: its middle trails
 *   its edges in a soft curve, and on a fast flick red and blue part by a hair;
 * - on a tilted card, light falls on the side under the pointer;
 * - the picture itself answers the pointer: it is dragged along by default, and
 *   `?hover=` can choose ripples or strings instead (see scripts/lib/card-effects.ts).
 * A canvas shows only while its card has some of that to show. The rest of the time the
 * page's own pictures do.
 */
import {
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  LinearSRGBColorSpace,
  Mesh,
  MirroredRepeatWrapping,
  NearestFilter,
  NoColorSpace,
  OrthographicCamera,
  PlaneGeometry,
  RedFormat,
  Scene,
  SRGBColorSpace,
  Texture,
  UnsignedByteType,
  VideoTexture,
} from 'three/webgpu';
import { cardEffects } from '../../../scripts/lib/card-effects';
import { readInner } from '../../../scripts/lib/inner-parallax';
import { isOver, readTilt, type Tilt } from '../../../scripts/lib/tilt';
import type { SceneInstance, Stage, Surface } from '../../types';
import { pageImageTexture } from '../page-image';
import { snapToPixels } from '../../pixels';
import { shiftOf } from '../lettering/read';
import { coverBox, coverFit, cropFit, layoutUnits, paintedFit, type Box, type Fit } from './cover';
import { Drag, DRAG_REACH, type Place } from './drag';
import { createCardMaterial } from './material';
import { mediaPose } from './pose';
import { ringOf, Ripples } from './ripples';
import { tuned } from '../../../scripts/tuning';
import { ScrollSpeed } from './scroll-speed';
import { stringCount, Strings } from './strings';

/** One canvas over each card, all drawn by one renderer (see Stage.surfaces). */
export const surfaces = true;

/** The share of full scroll speed at which the canvases take over from the page. */
const TAKE_OVER = 0.02;
/** A card leaning less than this (of a full lean) counts as flat: no light to draw. */
const FLAT = 0.003;
/** A longer gap between frames (asleep, off screen) is a fresh start, not a speed. */
const MAX_GAP = 0.25;
/**
 * …unless the scene was drawing: then this was a slow frame, up to this long, and all of it
 * counts. (Or cards would take many times as long to come to rest where frames are slow.)
 */
const MAX_FRAME = 1;
/** The frame time assumed after such a gap, in seconds. */
const FRESH_FRAME = 1 / 60;
/** Whether videos say when they show a new frame (three's VideoTexture listens for that). */
const HEARS_FRAMES = 'requestVideoFrameCallback' in HTMLVideoElement.prototype;

/** A material with its uniforms (see material.ts), on a mesh ready to draw. */
type Look = ReturnType<typeof createCardMaterial> & { scene: Scene };

interface Picture {
  map: Texture;
  /** A video that is running. */
  playing: boolean;
  /** The part of it that the frame shows. */
  fit: Fit;
  look: Look;
}

interface Card {
  surface: Surface;
  /**
   * The element that carries the parallax and tilt properties (see scripts/motion.ts,
   * scripts/card-tilt.ts): the gallery's link, a case study's panel.
   */
  link: HTMLElement;
  poster: HTMLImageElement | null;
  /** How the page crops the poster, if it does (a case study's cropped artwork). */
  crop: Fit | undefined;
  /** The part of the poster its frame shows, as measured in a frame and for a poster of this shape. */
  painted: { fit: Fit; width: number; height: number; aspect: number } | undefined;
  video: HTMLVideoElement | null;
  posterTexture: Texture | undefined;
  /** Width / height of the poster's own pixels. */
  posterAspect: number;
  /** True while the poster's pixels are being read. */
  posterPending: boolean;
  videoTexture: VideoTexture | undefined;
  visible: boolean;
  /** Where the pointer was on the card in the last frame, if it was on it. */
  touch: Place | undefined;
  drag: Drag | undefined;
  ripples: Ripples | undefined;
  strings: { state: Strings; bytes: Uint8Array; map: DataTexture } | undefined;
  /** What the canvas shows, so the same picture is not drawn twice. */
  drawn: readonly number[] | undefined;
}

/**
 * A still gets smaller copies of itself (mipmaps): a case study's picture can be shown
 * well below its size, and has to look as the page's own does, which Chromium draws
 * from such copies (see `SHARPER` in material.ts). A video is shown close to its own
 * size, and gets none.
 */
function prepare<T extends Texture>(map: T, still: boolean): T {
  map.colorSpace = SRGBColorSpace;
  map.generateMipmaps = still;
  map.minFilter = still ? LinearMipmapLinearFilter : LinearFilter;
  // The effects reach a little past the edges of a picture; mirroring hides that.
  map.wrapS = MirroredRepeatWrapping;
  map.wrapT = MirroredRepeatWrapping;
  map.needsUpdate = true;
  return map;
}

/** The crop the page gives a picture (`cropStyle()` in lib/layout.ts), if it has one. */
function cropOf(image: HTMLImageElement | null): Fit | undefined {
  const artwork = image?.closest<HTMLElement>('.artwork.cropped');
  if (!artwork) return undefined;
  const percent = (property: string) => Number.parseFloat(artwork.style.getPropertyValue(property));
  return cropFit(percent('--left'), percent('--top'), percent('--w'), percent('--h'));
}

/** One value per string (see strings.ts); each string shows as a hard-edged strip. */
function stringTexture(bytes: Uint8Array): DataTexture {
  const map = new DataTexture(bytes, bytes.length, 1, RedFormat, UnsignedByteType);
  map.colorSpace = NoColorSpace;
  map.minFilter = NearestFilter;
  map.magFilter = NearestFilter;
  map.needsUpdate = true;
  return map;
}

export async function create(stage: Stage): Promise<SceneInstance> {
  // The renderer would draw every canvas into an intermediate buffer first, to convert
  // its colours for the screen afterwards. The material does that conversion itself
  // (see material.ts), so the renderer is told there is none to do.
  stage.renderer.outputColorSpace = LinearSRGBColorSpace;

  const effects = cardEffects(location.search);
  const lit = effects.has('tilt');
  const touched = effects.has('drag') || effects.has('ripple') || effects.has('strum');

  const camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const geometry = new PlaneGeometry(2, 2);
  const blank = new Texture();
  const slack = stringTexture(Uint8Array.of(128));
  const looks: Look[] = [];
  const makeLook = (sample: Texture, still: boolean): Look => {
    const scene = new Scene();
    const look = { ...createCardMaterial(effects, sample, slack, still), scene };
    scene.add(new Mesh(geometry, look.material));
    looks.push(look);
    return look;
  };

  // Posters and videos each get a material of their own, because three.js brings a
  // video's colours into linear light differently (and differently on each backend),
  // and decides how when a material is built.
  const posterLook = makeLook(blank, true);
  // Compile now and draw once into the renderer's own canvas, which is not on the page:
  // the first scroll then waits neither for the shader nor for the GPU to set it up.
  await stage.renderer.compileAsync(posterLook.scene, camera);
  stage.renderer.render(posterLook.scene, camera);
  /** Built from the first video that has a frame; until then videos are left to the page. */
  let videoLook: Look | undefined;
  let videoLookAsked = false;
  function askForVideoLook(sample: VideoTexture) {
    if (videoLookAsked) return;
    videoLookAsked = true;
    const look = makeLook(sample, false);
    stage.renderer
      .compileAsync(look.scene, camera)
      // If that fails the material compiles when it is first drawn instead.
      .catch(() => undefined)
      .then(() => {
        videoLook = look;
        stage.wake();
      })
      .catch(() => undefined);
  }

  const speed = new ScrollSpeed();
  /** The scroll speed the cards flex with in this frame, −1…1 (see ScrollSpeed). */
  let flex = 0;
  const cards = stage.surfaces.flatMap((surface): Card[] => {
    const link = surface.element.closest<HTMLElement>('.project-card, .panel, .work');
    if (!link) return [];
    const poster = surface.element.querySelector('img');
    return [
      {
        surface,
        link,
        poster,
        crop: cropOf(poster),
        painted: undefined,
        video: surface.element.querySelector('video'),
        posterTexture: undefined,
        posterAspect: 1,
        posterPending: false,
        videoTexture: undefined,
        visible: false,
        touch: undefined,
        drag: undefined,
        ripples: undefined,
        strings: undefined,
        drawn: undefined,
      },
    ];
  });

  /**
   * Makes a texture of a card's video once the page shows it, ahead of the first scroll:
   * the first frame is uploaded and the material for videos built before they are needed.
   */
  function readyVideo(card: Card): VideoTexture | undefined {
    const { video } = card;
    if (card.videoTexture) return card.videoTexture;
    if (
      !card.visible ||
      !video?.classList.contains('ready') ||
      video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA ||
      video.videoHeight <= 0
    ) {
      return undefined;
    }
    card.videoTexture = prepare(new VideoTexture(video), false);
    stage.renderer.initTexture(card.videoTexture);
    askForVideoLook(card.videoTexture);
    return card.videoTexture;
  }

  /**
   * The part of a poster that its frame shows, pixel for pixel as the page paints the
   * two: Chromium paints the frame and the picture's box in whole device pixels each.
   * That can only be measured while the card lies flat and at its own size; until then,
   * and under a transform that turns or scales it, the numbers reckoned from the styles
   * have to do.
   *
   * @param aspect Width / height of the poster.
   */
  function posterFit(card: Card, aspect: number): Fit {
    const { surface, poster, painted } = card;
    const reckoned = card.crop ?? coverFit(surface.aspect, aspect);
    if (!poster) return reckoned;
    if (
      painted?.width === surface.width &&
      painted.height === surface.height &&
      painted.aspect === aspect
    ) {
      return painted.fit;
    }
    const shift = 'tilt' in card.link.dataset ? undefined : shiftOf(surface.element);
    if (!shift) return reckoned;
    const ratio = window.devicePixelRatio;
    const laid = (box: DOMRect): Box => ({
      left: layoutUnits(box.left - shift.x),
      top: layoutUnits(box.top - shift.y),
      width: layoutUnits(box.width),
      height: layoutUnits(box.height),
    });
    const pixels = (box: Box) => ({
      x: snapToPixels(box.left, box.width, ratio),
      y: snapToPixels(box.top, box.height, ratio),
    });
    const frame = laid(surface.element.getBoundingClientRect());
    const framePixels = pixels(frame);
    // The canvas knows its own pixels exactly, where it has one for each of the screen's.
    if (ratio === stage.pixelRatio && surface.columns > 0 && surface.rows > 0) {
      framePixels.x.length = surface.columns;
      framePixels.y.length = surface.rows;
    }
    const box = card.crop ? laid(poster.getBoundingClientRect()) : coverBox(frame, aspect);
    const fit = paintedFit(framePixels, pixels(box));
    if (!fit) return reckoned;
    card.painted = { fit, width: surface.width, height: surface.height, aspect };
    return fit;
  }

  /** The picture the page is showing: the video once it has a frame, the poster until then. */
  function currentPicture(card: Card): Picture | undefined {
    const { video, poster } = card;
    const videoTexture = readyVideo(card);
    if (video && videoTexture) {
      // The page already shows the video, so the poster would be the wrong picture.
      if (!videoLook) return undefined;
      const playing = !video.paused && !video.ended;
      // Without that callback nothing says when the video has a new frame, so every one counts.
      if (!HEARS_FRAMES && playing) videoTexture.needsUpdate = true;
      const aspect = video.videoWidth / video.videoHeight;
      return {
        map: videoTexture,
        playing,
        fit: coverFit(card.surface.aspect, aspect),
        look: videoLook,
      };
    }
    if (card.posterTexture && poster) {
      return {
        map: card.posterTexture,
        playing: false,
        fit: posterFit(card, card.posterAspect),
        look: posterLook,
      };
    }
    return undefined;
  }

  /** Reads the poster's pixels ahead of time, so the first scroll can already draw it. */
  function loadPoster(card: Card) {
    const { poster } = card;
    if (!poster || card.posterTexture || card.posterPending) return;
    card.posterPending = true;
    pageImageTexture(poster)
      .then(({ map, aspect }) => {
        if (!card.visible) {
          map.dispose();
          return;
        }
        card.posterTexture = prepare(map, true);
        card.posterAspect = aspect;
        // Upload it now, not in the middle of the first scroll.
        stage.renderer.initTexture(card.posterTexture);
        stage.wake();
      })
      // Not loaded or not decodable: the page shows its own poster, or none.
      .catch(() => undefined)
      .finally(() => {
        card.posterPending = false;
      });
  }

  /** Where the pointer is on a card, if it is on it and nothing lies in between. */
  function touchOn(card: Card, pointer: Place | undefined): Place | undefined {
    if (!pointer) return undefined;
    const box = card.surface.element.getBoundingClientRect();
    if (box.width <= 0 || box.height <= 0 || !isOver(pointer.x, pointer.y, box)) return undefined;
    if (!finger && !card.link.matches(':hover')) return undefined;
    return { x: (pointer.x - box.left) / box.width, y: (pointer.y - box.top) / box.height };
  }

  /**
   * Moves a card's pointer effects on by `seconds`. `travel` is how far the pointer
   * moved in that time, in CSS pixels. Says whether they have all come to rest.
   */
  function advance(card: Card, touch: Place | undefined, travel: Place, seconds: number): boolean {
    let resting = true;
    if (effects.has('drag')) {
      if (touch) card.drag ??= new Drag();
      if (card.drag) {
        const side = Math.min(card.surface.width, card.surface.height);
        card.drag.step(
          touch,
          travel.x / seconds,
          travel.y / seconds,
          side,
          seconds,
          tuned('pull'),
          tuned('bounce'),
        );
        resting &&= card.drag.resting;
      }
    }
    if (effects.has('ripple')) {
      if (touch) card.ripples ??= new Ripples();
      if (card.ripples) {
        card.ripples.step(touch, Math.hypot(travel.x, travel.y), seconds);
        resting &&= card.ripples.resting;
      }
    }
    if (effects.has('strum')) {
      if (touch && !card.strings) {
        const bytes = new Uint8Array(stringCount(card.surface.width)).fill(128);
        card.strings = { state: new Strings(bytes.length), bytes, map: stringTexture(bytes) };
      }
      const { strings } = card;
      if (strings) {
        if (touch && card.touch) strings.state.pluck(card.touch.x, touch.x, travel.x / seconds);
        if (!strings.state.resting) {
          strings.state.step(seconds);
          strings.state.write(strings.bytes);
          strings.map.needsUpdate = true;
        }
        resting &&= strings.state.resting;
      }
    }
    return resting;
  }

  /**
   * Draws a card's picture into its canvas, which shows it. `lively` says that
   * something other than the values compared here is moving.
   */
  function draw(card: Card, tilt: Tilt, lively: boolean): 'none' | 'still' | 'moving' {
    const picture = currentPicture(card);
    // Without a picture the page's own shows.
    if (!picture) {
      card.surface.hide();
      card.drawn = undefined;
      return 'none';
    }
    const { surface } = card;
    const { look } = picture;
    const pose = mediaPose(readInner(card.link), tilt);
    const share = picture.fit;
    const values = [
      picture.map.id,
      // Counts up with each new frame of a video.
      picture.map.version,
      pose.shiftX,
      pose.shiftY,
      pose.scale,
      share.x,
      share.y,
      share.centreX,
      share.centreY,
      tilt.leanX,
      tilt.leanY,
      surface.width,
      surface.height,
    ];
    // A playing video keeps the scene awake, but is drawn again only for a new frame.
    const state = lively || picture.playing ? 'moving' : 'still';
    const same = card.drawn?.every((value, index) => value === values[index]) === true;
    if (!lively && same) return state;

    for (const lookup of look.pictures) lookup.value = picture.map;
    look.amount.value = flex;
    look.shift.value.set(pose.shiftX, pose.shiftY);
    look.scale.value = pose.scale;
    look.fit.value.set(share.x, share.y);
    look.centre.value.set(share.centreX, share.centreY);
    look.size.value.set(surface.width, surface.height);
    look.lean.value.set(tilt.leanX, tilt.leanY);
    if (card.drag) {
      look.grip.value.set(card.drag.x, card.drag.y);
      look.pull.value.set(card.drag.pullX, card.drag.pullY);
    } else {
      look.pull.value.set(0, 0);
    }
    look.reach.value = Math.max(1, Math.min(surface.width, surface.height) * DRAG_REACH);
    look.rings.forEach((ring, index) => {
      const drop = card.ripples?.drops[index];
      if (drop && drop.strength > 0) {
        const { radius, strength } = ringOf(drop);
        ring.value.set(drop.x, drop.y, radius, strength);
      } else {
        ring.value.set(0, 0, 0, 0);
      }
    });
    if (look.strings) look.strings.value = card.strings?.map ?? slack;
    surface.render(look.scene, camera);
    card.drawn = values;
    return state;
  }

  function freeTextures(card: Card) {
    card.posterTexture?.dispose();
    card.videoTexture?.dispose();
    card.strings?.map.dispose();
    card.posterTexture = undefined;
    card.videoTexture = undefined;
    card.strings = undefined;
  }

  /** Back to the page's own picture, with every effect at rest. */
  function rest(card: Card) {
    card.surface.hide();
    card.drawn = undefined;
    card.touch = undefined;
    card.drag = undefined;
    card.ripples = undefined;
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
          readyVideo(card);
        } else {
          rest(card);
          card.surface.release();
          freeTextures(card);
        }
      }
    },
    { rootMargin: '15%' },
  );
  for (const card of cards) visibility.observe(card.surface.element);

  // What wakes the scene: the page scrolling, the pointer moving, the page placing a
  // card's media differently (parallax, tilt), and a video starting to play.
  const wake = () => stage.wake();
  window.addEventListener('scroll', wake, { passive: true });
  let pointer: Place | undefined;
  /** It is a finger: it hovers over nothing, and takes the page along as it scrolls. */
  let finger = false;
  let lastPointer: Place | undefined;
  if (touched) {
    stage.onPointer((sample) => {
      pointer = sample.inside ? { x: sample.clientX, y: sample.clientY } : undefined;
      finger = sample.type === 'touch';
      stage.wake();
    });
  }
  const placement = new MutationObserver(wake);
  const videoListeners = new Map<HTMLVideoElement, () => void>();
  for (const card of cards) {
    placement.observe(card.link, { attributes: true, attributeFilter: ['style'] });
    if (!card.video) continue;
    const onFrame = () => {
      readyVideo(card);
      stage.wake();
    };
    videoListeners.set(card.video, onFrame);
    card.video.addEventListener('playing', onFrame);
    card.video.addEventListener('loadeddata', onFrame);
  }

  let flexing = false;
  let lastTime = performance.now();
  /** The last frame asked for another. */
  let running = false;
  let lastPosition = window.scrollY;

  return {
    resize() {
      // Each surface follows its own card; the pictures are measured as they are drawn.
    },
    frame() {
      const now = performance.now();
      const elapsed = (now - lastTime) / 1000;
      const position = window.scrollY;
      const fresh = elapsed <= 0 || elapsed >= (running ? MAX_FRAME : MAX_GAP);
      const seconds = fresh ? FRESH_FRAME : elapsed;
      if (!fresh) speed.step(position - lastPosition, seconds, tuned('bounce'));
      const scrolled = position - lastPosition;
      if (elapsed > 0) {
        lastTime = now;
        lastPosition = position;
      }
      // How far the pointer moved since the last frame; nothing known after a gap.
      const travel =
        pointer && lastPointer && !fresh
          ? {
              x: pointer.x - lastPointer.x,
              y: pointer.y - lastPointer.y + (finger ? scrolled : 0),
            }
          : { x: 0, y: 0 };
      lastPointer = pointer;

      if (Math.abs(speed.amount) > TAKE_OVER) flexing = true;
      else if (speed.settled) flexing = false;
      // As strong as the page says (src/lib/effects.ts).
      flex = flexing ? speed.amount * tuned('flex') : 0;

      let showing = false;
      let moving = !speed.settled;
      for (const card of cards) {
        if (!card.visible) continue;
        const touch = touched ? touchOn(card, pointer) : undefined;
        const resting = !touched || advance(card, touch, travel, seconds);
        card.touch = touch;
        const tilt = readTilt(card.link);
        const leaning = lit && Math.hypot(tilt.leanX, tilt.leanY) > FLAT;
        if (!flexing && !leaning && resting) {
          card.surface.hide();
          card.drawn = undefined;
          continue;
        }
        const state = draw(card, tilt, flexing || !resting);
        if (state !== 'none') showing = true;
        if (state === 'moving' || !resting) moving = true;
      }
      if (showing) stage.host.dataset.webglActive = '';
      else delete stage.host.dataset.webglActive;
      running = moving;
      return moving;
    },
    dispose() {
      window.removeEventListener('scroll', wake);
      visibility.disconnect();
      placement.disconnect();
      delete stage.host.dataset.webglActive;
      for (const [video, onFrame] of videoListeners) {
        video.removeEventListener('playing', onFrame);
        video.removeEventListener('loadeddata', onFrame);
      }
      for (const card of cards) {
        rest(card);
        freeTextures(card);
      }
      for (const look of looks) look.material.dispose();
      geometry.dispose();
      blank.dispose();
      slack.dispose();
    },
  };
}
