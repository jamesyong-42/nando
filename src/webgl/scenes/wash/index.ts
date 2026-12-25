/**
 * The wash between two pages. Below a page's footer lies a runway, one window tall: as
 * the visitor scrolls into it, a sheet of colour comes up the window with the scroll.
 * Near the runway's end the sheet goes on by itself. Once it covers the window the next
 * page opens, under it; there the same sheet, drawn by the same scene, moves straight on
 * and off the far side.
 *
 * A link that leads to such a page (`a[data-wash]`) is followed under the wash as well:
 * clicked, the wash spreads from the click until it covers the window by itself.
 *
 * The sheet carries the next page's heading, set as that page sets it, in ink: half-way
 * down the window while the wash comes up and the page changes. As the wash leaves, it
 * takes the heading with it, up to the heading's own place: the heading moves as the
 * edge does, starting as the edge gets to it and coming to rest behind it. On the page
 * that opens, the canvas draws the heading only where the sheet still lies; where the
 * sheet has gone the page's own heading shows, in its own colour, and that one is moved
 * with the canvas's. So there is one heading throughout, which the edge passes through
 * on its way, and which changes colour as it does.
 *
 * Before the heading the sheet puts words of its own, "this is" in the owner's hand
 * (src/lib/wash-lead.ts), which the page's heading has not: they hang off the heading in
 * wash.css and move with it, and dissolve as the edge takes it home. On the one page
 * that has them itself, in that place, they come to lie on the page's own and stay.
 *
 * The page change itself is an ordinary navigation, hidden by two pictures that are the
 * same: the canvas at full cover on the page that is left, and plain CSS on the page
 * that opens (see the script in Site.astro), which this scene takes over from as soon
 * as it runs there.
 */
import { prefetch } from 'astro:prefetch';
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  LinearSRGBColorSpace,
  Mesh,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
} from 'three/webgpu';
import { HAND_CHARACTER } from '../../../lib/wash-lead';
import { Spring } from '../../../scripts/lib/spring';
import { snapToPixels } from '../../pixels';
import type { SceneInstance, Stage } from '../../types';
import { loadAtlas, loadHand } from '../lettering/atlas';
import type { FontData } from '../lettering/font';
import { handPlacement } from '../lettering/hand';
import { buildQuads, type Placement } from '../lettering/layout';
import { paintedOrigin, readPlacements } from '../lettering/read';
import { paintedGrowth } from '../lettering/weight';
import { Drops } from './drops';
import { Edge, type EdgePhysics } from './edge';
import { PageHold } from './hold';
import {
  amble,
  carriedBy,
  headingPlace,
  carryWay,
  Departure,
  drawnAt,
  dissolvedBy,
  edgeTravel,
  dropLeft,
  filmSpread,
  glide,
  LEAVE,
  PLAIN_LEADS,
  RECEDE,
  runwayProgress,
  spill,
  spillTime,
  sweep,
  titleDrop,
  type HeadingBox,
  type Leads,
} from './journey';
import { INK_AHEAD, INK_BEHIND, INK_COVERS } from './ink';
import { carriedSearch, letterLook, soaks, spreads, washLook, type WashLook } from './looks';
import { createWashMaterials, DROPS, LAYERS } from './material';
import { Pool } from './pool';

/** The wash smooths its own edges. */
export const flat = true;

/** How many points each layer's edge has: for ribbons, how many bands there are. */
const POINTS: Record<WashLook, number> = { ink: 36, blot: 30, tide: 36, ribbons: 17, bloom: 30 };
const PHYSICS: Record<WashLook, EdgePhysics> = {
  // Ink does not slosh: its edge is slower to answer and quick to come to rest.
  ink: { stiffness: 110, coupling: 2600, damping: 5.5, limit: 120 },
  blot: { stiffness: 110, coupling: 1800, damping: 5.5, limit: 110 },
  tide: { stiffness: 150, coupling: 2600, damping: 3.2, limit: 120 },
  ribbons: { stiffness: 190, coupling: 0, damping: 4.6, limit: 130 },
  bloom: { stiffness: 150, coupling: 1800, damping: 3.4, limit: 110 },
};
/** How quickly the edge follows the scroll position (radians per second). */
const FOLLOW = 26;
/**
 * A moving edge trails behind its place, each point by its own share of the speed: so
 * it is level at rest and rolls when it moves. In seconds: the least, and the most
 * more than that. The films trail less; they are thin and quick.
 */
const TRAIL = { least: 0.01, more: 0.07 } as const;
const FILM_TRAIL = 0.6;
/** At rest the edge still breathes, by this many CSS pixels. */
const SWELL = 4;
/** How far ahead of the body each film runs: at rest, and more with the speed (px per px/s). */
const LEADS = [
  { rest: 74, speed: 0.05, most: 190 },
  { rest: 34, speed: 0.024, most: 95 },
] as const;
/** The same for ink: the water that runs ahead of it, and the thin ink between the two. */
const INK_LEADS = [
  { rest: 96, speed: 0.06, most: 230 },
  { rest: 30, speed: 0.03, most: 100 },
] as const;
/**
 * Ink reaches ahead of its plain edge and settles some way behind it: that much further
 * outside the window the edge has to start and end. Coming in, the reach leads; going
 * out, what has settled does.
 */
const INK_IN: Leads = { in: INK_AHEAD, out: INK_BEHIND + 50 };
const INK_OUT: Leads = { in: INK_BEHIND, out: INK_AHEAD + 50 };
/**
 * Ink that follows the scroll goes only as far as it takes to hide the window: the last
 * of the scroll then still brings ink up it. At the end of the runway the ink goes on by
 * itself (`flood`), from wherever it has got to, until it has settled: in this many
 * seconds at least.
 */
const INK_FOLLOWS: Leads = { in: INK_AHEAD, out: INK_COVERS };
const SETTLE_LEAST = 0.15;
/** Ink has further to go: it takes this many times as long to leave or fall back. */
const INK_SLOWER = 1.15;
/** The pointer draws the edge to itself from this far away, over this width (CSS pixels). */
const PULL_REACH = 150;
const PULL_WIDTH = 120;
const PULL = 0.85;
/** Drops fly off an edge faster than this (CSS pixels per second), this many a second. */
const THROW_ABOVE = 900;
const THROW_RATE = 9;
/** What pulls a thrown drop back, in CSS pixels per second squared… */
const THROW_PULL = 2600;
/** …and the fastest it may leave: fast enough to fly a third of a window. */
const THROW_MOST = 1300;
/** Ink: how much deeper its colour is where the pigment has collected (a power of it). */
const DENSE = 2.3;
/** The heading's blue has nothing to lose to a power: it is darkened by this as well. */
const DEEP = 0.62;
/** The heading's letters have set into type this many ems behind the edge… */
const SET = 1.5;
/** …and at the latest with the edge this many CSS pixels short of where the page changes. */
const SET_SPARE = 20;
/**
 * On the page that opens, the wash stays put until the page has loaded: but no longer
 * than this, in seconds.
 */
const HOLD_MOST = 0.25;
/** A leaving wash shows nothing for at least this long, in seconds: it starts below the window. */
const UNSEEN = 0.04;
/**
 * A link followed under the wash: the wash spreads from where it was clicked. It starts
 * this close to showing, in CSS pixels, and as a round drop: the ink's pattern has its
 * full say only this far from the middle.
 */
const DROP_START = 40;
const DROP_ROUND = 300;
/**
 * A leaving wash takes the heading with it (`carryWay`). It shows the page about this
 * far ahead of its edge already, in CSS pixels, and its last is gone about this far
 * behind: the edge's waves and films, or how far ink runs and lingers in the paper.
 */
const CARRY = { reach: 60, tail: 110 } as const;
/** What says how the heading is carried: how far below its own place it is (wash.css). */
const DROP = '--wash-title-drop';
const INK_CARRY = { reach: 60, tail: 170 } as const;
/**
 * The page's own "this is", where it has the words in the place the wash has them
 * (ShowcasePanel.astro): the two are one if they lie within this many CSS pixels.
 */
const OWN_WORDS = '.panel[data-wash-hand]';
const SAME_PLACE = 1.5;
/**
 * A phone's heading: where it is set and how far its lettering reaches, which a link
 * names for the page it leads to (`data-wash-phone`), and the quarter turn it lies at,
 * which is taken off while it is measured (case-study.css, wash.css).
 */
const PHONE_SET = [
  '--head-x',
  '--head-y',
  '--head-w',
  '--head-h',
  '--head-from',
  '--head-to',
] as const;
const TURN = '--wash-turn';
/** If the next page has not opened this long after it was asked for, the wash falls back. */
const GIVE_UP = 5000;
/** How the page that is left tells the next one to open covered (see Site.astro). */
const HANDOVER = 'wash';

type Phase =
  /** Nothing to draw. */
  | 'rest'
  /** The edge follows the scroll through the runway. */
  | 'cover'
  /** The wash covers the window by itself: a link that it leads through was followed. */
  | 'flood'
  /** The window is covered and the next page has been asked for. */
  | 'held'
  /** This page opened covered; the wash waits for it to be ready. */
  | 'hold'
  /** The wash moves on and off the far side. */
  | 'leave'
  /** The wash falls back the way it came: the visitor returned to a covered page. */
  | 'recede';

export async function create(stage: Stage): Promise<SceneInstance> {
  const root = document.documentElement;
  const found = stage.host.parentElement?.querySelector<HTMLElement>('.wash-title');
  if (!found) throw new Error('the wash needs its title');
  const label: HTMLElement = found;
  const look = washLook(window.location.search);
  const arriving = root.dataset.wash === 'in';
  // Where scrolling on past the page's end leads: its footer's next page, or what a page
  // without a footer names (`data-wash-onward`).
  const next = look
    ? document.querySelector<HTMLAnchorElement>('.neighbors a[data-wash], a[data-wash-onward]')
    : null;
  const runway = document.querySelector<HTMLElement>('.wash-runway');
  if (!look || (!arriving && !document.querySelector('a[data-wash]'))) {
    // Nothing to do here; the page changes as it does without the wash. A page that
    // opened covered all the same lets its cover slide away (see scripts/wash.ts).
    if (arriving) stage.host.dataset.washDeclined = '';
    const nothing = () => undefined;
    return { resize: nothing, frame: () => false, dispose: nothing };
  }

  const points = POINTS[look];
  const inked = soaks(look);
  /** The look's own way: outwards from below the window, or up from its bottom. */
  const dome = spreads(look);
  const films = inked ? INK_LEADS : LEADS;
  /** How far outside the window the edge starts and ends, while the wash leaves and otherwise. */
  const leadsFor = (leaving: boolean) => (inked ? (leaving ? INK_OUT : INK_IN) : PLAIN_LEADS);
  /** The same for an edge that follows the scroll. */
  const follows = inked ? INK_FOLLOWS : PLAIN_LEADS;
  const start = -leadsFor(false).in;
  const leaveIn = LEAVE * (inked ? INK_SLOWER : 1);
  const recedeIn = RECEDE * (inked ? INK_SLOWER : 1);
  /** The pace at which the wash leaves, and at which it falls back. */
  const leaves = inked ? sweep : glide;
  const recedes = inked ? amble : glide;
  const carry = inked ? INK_CARRY : CARRY;
  await document.fonts.ready;
  // (Without its words the wash is still a wash: it carries the heading alone.)
  const [{ font, texture }, hand] = await Promise.all([
    loadAtlas(Number(getComputedStyle(label).fontWeight)),
    loadHand().catch(() => undefined),
  ]);
  stage.renderer.outputColorSpace = LinearSRGBColorSpace;
  const pools = {
    title: new Pool(texture, font),
    lead: new Pool(hand?.texture ?? texture, hand?.font ?? font),
  };
  const letters = letterLook(window.location.search);
  const materials = createWashMaterials(look, points, letters, pools, {
    title: font.stem,
    lead: (hand?.font ?? font).stem,
  });
  const scene = new Scene();
  const camera = new OrthographicCamera(0, 1, 0, 1, -1, 1);
  const sheetGeometry = new BufferGeometry();
  const sheetCorners = new BufferAttribute(new Float32Array(12), 3);
  sheetGeometry.setAttribute('position', sheetCorners);
  sheetGeometry.setIndex([0, 2, 1, 1, 2, 3]);
  const sheet = new Mesh(sheetGeometry, materials.sheet);
  /** The heading, and the words before it: two letterings, drawn by one mesh. */
  const title = typeset(materials.title, font);
  const lead = typeset(materials.lead, hand?.font ?? font);
  const lettering = new Mesh(new PlaneGeometry(1, 1), materials.lettering);
  sheet.frustumCulled = false;
  lettering.frustumCulled = false;
  scene.add(sheet, lettering);

  const edges = Array.from({ length: LAYERS }, () => new Edge(points, PHYSICS[look]));
  const targets = new Float32Array(points);
  /** Each layer's own unevenness: where along the edge it trails most. */
  const grain = Array.from({ length: LAYERS }, (_, index) => ({
    a: 0.31 + index * 0.07,
    b: 0.83 - index * 0.11,
    shift: index * 2.4,
  }));
  /** Ribbons: each band's own share, the same for every layer of it. */
  const bands = Array.from({ length: points }, (_, index) => {
    const wave = Math.sin(index * 12.9898) * 43758.5453;
    return wave - Math.floor(wave);
  });
  const drops = new Drops(DROPS);
  const tone = new Color();
  const departure = new Departure();
  const front = new Spring(FOLLOW, 1, start);

  let width = 1;
  let height = 1;
  /** How far the wash has to go to cover the window, and (bloom) where it swells from. */
  let span = 1;
  let middle = { x: 0, y: 0 };
  /** The wash goes outwards from `middle` now… */
  let outwards = dome;
  /** …and all the way round it: it spreads from where a link was clicked. */
  let ring = false;
  let phase: Phase = arriving ? 'hold' : 'rest';
  /** Seconds in the current phase, and frames drawn since the scene started. */
  let clock = 0;
  let drawn = 0;
  let time = 0;
  /** Where the body's edge is on its way and how fast it moves (CSS pixels, per second). */
  let travel = arriving ? Infinity : start;
  let speed = 0;
  let covered = false;
  let pointer: { x: number; y: number } | undefined;
  /** The title has to be read from the page again. */
  let stale = true;
  /** How far below its own place the heading waits, in CSS pixels (see `titleDrop`). */
  let drop = 0;
  /** What of the window the heading takes up in its own place. */
  let home = { left: 0, right: 0, top: 0, foot: 0 };
  /** The same for the words before it, if there are any. */
  let homeOfWords: typeof home | undefined;
  /** The heading's box where it was read, from the canvas's corner: it is turned about its middle. */
  let pivot: HeadingBox = { left: 0, top: 0, width: 0, height: 0 };
  /** The heading is set as a phone's: turned a quarter clockwise about its box's middle. */
  let turned = false;
  /** The share of its way home the heading still has to go, and what is laid out. */
  let left = 1;
  let laid: number | undefined;
  let fetched = false;
  /** What the copy of the heading holds: the lines of the page the wash leads to. */
  let carried: string | undefined;
  let giveUp: number | undefined;
  /** A flood: the link that was followed, where the edge set out from and how long it takes. */
  let bound: HTMLAnchorElement | undefined;
  let floodFrom = start;
  let floodIn = 1;
  /** The page that is left stays scrolled where it is (and is not moved to its runway). */
  let stays = false;

  if (next && runway) root.dataset.washRunway = '';
  /** The heading of the page a link leads to, line by line: what the wash brings with it. */
  const linesOf = (link: HTMLAnchorElement | null) =>
    (link?.dataset.wash ?? '').split('\n').filter((line) => line !== '');
  /** The copy is set as a phone's heading now, turned (`--wash-turned` in wash.css). */
  const isTurned = () => getComputedStyle(label).getPropertyValue('--wash-turned').trim() === '1';
  const shown = (element: HTMLElement) => element.getClientRects().length > 0;
  /**
   * Where the heading is read from. On a page that opens covered, its own heading (which
   * moves if the page scrolls); the copy in the wash's layer stands in for it until the
   * canvas draws. Afterwards, and on a page that is left, that copy, set to the heading
   * of the page the wash leads to.
   *
   * Either is laid out as the heading is carried, moved down by `--wash-title-drop`
   * (wash.css). It is read in its own place, without that (`plainly`), and the canvas
   * moves what it read the same way.
   */
  turned = isTurned();
  const own = arriving
    ? [...document.querySelectorAll<HTMLElement>('.case-header h1, .phone-heading h1')].find(shown)
    : undefined;
  /** The page's own heading is set as the copy is: the wash can take the one to the other. */
  const alike = own?.matches(turned ? '.phone-heading h1' : '.case-header h1') === true;
  /**
   * The wash takes the heading home as it leaves. Not to a heading that is set another
   * way than the copy (a page without a phone's heading, on a phone): there the heading
   * stays as it is, and leaves with the wash.
   */
  let carries = !own || alike;
  let source = (alike ? own : undefined) ?? label;
  /**
   * What holds the page's own heading, for as long as the wash moves it. The heading is
   * moved through that, not by its own style: its lettering's scene watches that for
   * changes, and takes the heading over at each one.
   */
  let holder =
    source === label ? null : source.closest<HTMLElement>('.case-header, .phone-heading');
  if (holder) holder.dataset.washCarried = '';
  /**
   * The page's own "this is", if it has the words where the wash has them: then the wash's
   * come to lie on them, and both go home with the heading (`place` says whether).
   */
  const ownWords =
    holder && !turned
      ? ([...document.querySelectorAll<HTMLElement>(OWN_WORDS)].find(shown) ?? null)
      : null;
  let wordsStay = false;
  /** What the wash moves of the page, with the heading it carries. */
  const moved = () => [holder, wordsStay ? ownWords : null];
  /** Leaves the page's heading to the page again, in its own place. */
  function letGo() {
    for (const element of [holder, ownWords]) {
      if (!element) continue;
      delete element.dataset.washCarried;
      element.style.removeProperty(DROP);
    }
    holder = null;
    wordsStay = false;
  }
  /**
   * Lays the heading out as it is carried now (wash.css): the page's own, and the copy
   * too, which then stands where the canvas left off, should the canvas be lost.
   * Returns how far below its own place that is.
   */
  function lay() {
    const now = dropLeft(drop, left, window.devicePixelRatio);
    if (now !== laid) {
      laid = now;
      label.style.setProperty(DROP, `${now}px`);
      for (const element of moved()) element?.style.setProperty(DROP, `${now}px`);
    }
    return now;
  }
  /** Measures with the heading in its own place: as the page sets it, unmoved and unturned. */
  function plainly<T>(measure: () => T): T {
    label.style.removeProperty(DROP);
    for (const element of moved()) element?.style.removeProperty(DROP);
    label.style.setProperty(TURN, '0deg');
    holder?.style.setProperty(TURN, '0deg');
    laid = undefined;
    try {
      return measure();
    } finally {
      label.style.removeProperty(TURN);
      holder?.style.removeProperty(TURN);
      lay();
    }
  }
  /** The words before the heading, which hang off the copy whatever is read. */
  const wordsOf = () => label.querySelector<HTMLElement>('.wash-lead');
  /** Sets the copy to the heading of the page a link leads to, as this window sets headings. */
  function bring(link: HTMLAnchorElement | null) {
    const turn = isTurned();
    const phone = turn ? link?.dataset.washPhone : undefined;
    const key = `${turn ? 'turned' : 'plain'}\n${phone ?? link?.dataset.wash ?? ''}`;
    if (source === label && carried === key) return;
    source = label;
    carried = key;
    carries = true;
    const lines = linesOf(link);
    // The words before the heading go with any heading, and with nothing else: a box
    // that wash.css paints them in.
    const words = document.createElement('span');
    words.className = 'wash-lead';
    const opening = lines.length > 0 || phone !== undefined ? [words] : [];
    let written = lines.join('\n');
    if (phone !== undefined) {
      // Where that page sets its heading, then the heading as it is written there.
      const split = phone.indexOf('|');
      const numbers = phone.slice(0, split).split(',');
      for (const [index, property] of PHONE_SET.entries()) {
        label.style.setProperty(property, numbers[index] ?? '');
      }
      written = phone.slice(split + 1);
      label.replaceChildren(...opening, written);
    } else {
      for (const property of PHONE_SET) label.style.removeProperty(property);
      label.replaceChildren(
        ...opening,
        ...(turn
          ? [written]
          : lines.flatMap((line, index) =>
              index > 0 ? [document.createElement('br'), line] : [line],
            )),
      );
    }
    // Its lines once more, for the rule that cuts the words out of its letters (wash.css).
    label.dataset.lines = written;
    stale = true;
  }

  /** Where the way starts at a place along the edge, and which way it leads. */
  function wayAt(along: number) {
    if (outwards) {
      const angle = along * Math.PI * (ring ? 2 : 1);
      return { x: middle.x, y: middle.y, towardsX: Math.cos(angle), towardsY: -Math.sin(angle) };
    }
    const across = look === 'ribbons' ? (Math.floor(along * points) + 0.5) / points : along;
    return { x: across * width, y: height, towardsX: 0, towardsY: -1 };
  }
  /** A point of the window on the way: how far along, and where along the edge. */
  function onWay(x: number, y: number) {
    if (outwards) {
      const far = Math.hypot(x - middle.x, y - middle.y);
      const angle = Math.atan2(middle.y - y, x - middle.x);
      return {
        along: Math.min(1, Math.max(0, angle / Math.PI)),
        far: far - materials.base.value,
        run: Math.max(far, 1) * Math.PI,
      };
    }
    return { along: x / width, far: height - y, run: width };
  }
  const sideNow = () => (phase === 'leave' ? -1 : 1);
  const middleOf = ({ left: from, right }: typeof home) => (from + right) / 2;

  /**
   * Where the heading belongs, and how far below that it waits. The script that places
   * the copy on a page that opens covered works this out the same way (Site.astro).
   */
  function place() {
    turned = isTurned();
    plainly(() => {
      const box = label.getBoundingClientRect();
      home = headingPlace(box, turned);
      const words = wordsOf()?.getBoundingClientRect();
      homeOfWords = words && headingPlace(words, turned, box);
      drop =
        label.textContent.trim() === '' ? 0 : titleDrop(root.clientHeight, home.top, home.foot);
      // The page's own words are the wash's if they lie where the wash's do: while the
      // wash has that page's own heading to take home, not when it leads on from there.
      const own = ownWords?.getBoundingClientRect();
      wordsStay =
        holder !== null &&
        carries &&
        own !== undefined &&
        words !== undefined &&
        (['left', 'top', 'right', 'bottom'] as const).every(
          (side) => Math.abs(own[side] - words[side]) < SAME_PLACE,
        );
      if (ownWords) ownWords.toggleAttribute('data-wash-carried', wordsStay);
    });
  }
  /** Lettering the wash carries: it is drawn into a pool's pictures, from its own font. */
  function typeset({ pool, em, grow, setting, gone }: typeof materials.title, from: FontData) {
    let glyphs = new BufferGeometry();
    /** What the pool holds: the heading is often read again, and seldom another. */
    let poured = '';
    return {
      em,
      setting,
      gone,
      /** Where its pictures lie. */
      region: pool.region,
      /** There is something to draw. */
      has: false,
      /**
       * Draws letters into the pool.
       *
       * @param heavier How much heavier the browser paints them, in device pixels a side.
       */
      pour(placements: readonly Placement[], size: number, ratio: number, heavier: number) {
        const key = JSON.stringify([size, ratio, placements]);
        if (key === poured) return true;
        const quads = placements.length > 0 ? buildQuads(placements, from) : undefined;
        if (!quads) return false;
        poured = key;
        glyphs.dispose();
        glyphs = new BufferGeometry();
        glyphs.setAttribute('position', new BufferAttribute(quads.positions, 3));
        glyphs.setAttribute('uv', new BufferAttribute(quads.uvs, 2));
        glyphs.setIndex(new BufferAttribute(quads.indices, 1));
        pool.pour(stage.renderer, glyphs, quads, size, ratio, heavier);
        em.value = size;
        grow.value = heavier / (size * ratio);
        return true;
      },
      dispose() {
        glyphs.dispose();
        pool.dispose();
      },
    };
  }
  /** Lays the mesh over all the pictures there are, and says where the words' are in it. */
  function spread() {
    const regions = [title, lead].filter((type) => type.has).map((type) => type.region);
    const left = Math.min(...regions.map((region) => region.left));
    const top = Math.min(...regions.map((region) => region.top));
    const right = Math.max(...regions.map((region) => region.left + region.width));
    const foot = Math.max(...regions.map((region) => region.top + region.height));
    const corners = lettering.geometry.getAttribute('position');
    for (const [index, [across, down]] of (
      [
        [left, top],
        [right, top],
        [left, foot],
        [right, foot],
      ] as const
    ).entries()) {
      corners.setXYZ(index, across, down, 0);
    }
    corners.needsUpdate = true;
    const { left: x, top: y, width: wide, height: high } = lead.region;
    materials.leadWithin.value.set(x, y, x + wide, y + high);
  }
  /** Reads the heading's letters in their own place, and the colours. */
  function read() {
    stale = false;
    const ratio = stage.pixelRatio;
    const style = getComputedStyle(label);
    const words = wordsOf();
    const origin = paintedOrigin(stage.host, ratio);
    const [heading, opening] = plainly(() => {
      const box = source.getBoundingClientRect();
      if (origin) {
        pivot = {
          left: box.left - origin.x,
          top: box.top - origin.y,
          width: box.width,
          height: box.height,
        };
      }
      const all = origin ? readPlacements(source, font.ascender, origin, ratio) : undefined;
      // The words before the heading are a picture, laid out by the page in a box: it
      // paints them over the whole device pixels that box is snapped to.
      const laid = words?.getBoundingClientRect();
      return [
        all?.placements,
        origin && laid && hand
          ? handPlacement(hand.font, {
              left: snapToPixels(laid.left, laid.width, ratio).start / ratio - origin.x,
              top: snapToPixels(laid.top, laid.height, ratio).start / ratio - origin.y,
              width: snapToPixels(laid.left, laid.width, ratio).length / ratio,
            })
          : undefined,
      ];
    });
    const size = Number.parseFloat(style.fontSize);
    title.has = title.pour(
      heading ?? [],
      size,
      ratio,
      paintedGrowth(navigator.userAgent, size * ratio),
    );
    lead.has = title.has && opening !== undefined && lead.pour([opening], opening.size, ratio, 0);
    if (title.has) spread();
    const { value: ink } = materials.ink;
    ink.setStyle(style.color, LinearSRGBColorSpace);
    materials.inkDense.value.setRGB(ink.r ** DENSE, ink.g ** DENSE, ink.b ** DENSE * DEEP);
    tone.setStyle(
      getComputedStyle(root).getPropertyValue('--splash').trim() || '#eaff00',
      LinearSRGBColorSpace,
    );
    materials.colour.value.set(tone.r, tone.g, tone.b);
    // Where pigment collects, a colour is deeper: each part of it by the same power.
    materials.dense.value.set(tone.r ** DENSE, tone.g ** DENSE, tone.b ** DENSE);
  }

  /** The look's own way across a window of this size, for a wash that follows the scroll. */
  function ownWay(x = width / 2) {
    outwards = dome;
    ring = false;
    materials.radial.value = dome ? 1 : 0;
    materials.seed.value.set(0, 1);
    materials.base.value = 0;
    span = height;
    if (!dome) return;
    // The dome swells from below the window, under the pointer if there is one.
    middle = { x, y: height * 1.3 };
    materials.origin.value.set(middle.x, middle.y);
    materials.base.value = height * 0.3;
    span =
      Math.max(Math.hypot(middle.x, middle.y), Math.hypot(width - middle.x, middle.y)) -
      materials.base.value;
  }
  /** Outwards from a point in the window, as far as its furthest corner. */
  function spreadFrom(x: number, y: number) {
    outwards = true;
    ring = true;
    // A hair off whole pixels: no pixel's middle is the point itself, which has no direction.
    middle = { x: x + 0.013, y: y + 0.013 };
    materials.radial.value = 1;
    materials.origin.value.set(middle.x, middle.y);
    materials.base.value = 0;
    materials.seed.value.set(1, DROP_ROUND);
    span = Math.max(
      ...[0, width].flatMap((cornerX) =>
        [0, height].map((cornerY) => Math.hypot(cornerX - middle.x, cornerY - middle.y)),
      ),
    );
  }

  function setActive(active: boolean) {
    if (active) stage.host.dataset.webglActive = '';
    else delete stage.host.dataset.webglActive;
  }
  function enter(to: Phase) {
    phase = to;
    clock = 0;
  }

  // The page does not scroll while the wash hides any of it. A page that has just opened
  // stays at its top until the wash has left it altogether: its heading is the last thing
  // the wash uncovers, and has to be under the one the wash carries until then.
  const page = new PageHold();
  if (arriving) page.hold();

  /** The scroll position at which the runway begins, and the furthest the page scrolls. */
  const scrollEnd = () => root.scrollHeight - window.innerHeight;
  const runwayStart = () => scrollEnd() - (runway?.offsetHeight ?? 0);

  /**
   * A link to a place on this page: under the cover the page is brought there, and the
   * wash leaves as it leaves a page that has just opened. False if it leads elsewhere.
   */
  function arriveHere(to: HTMLAnchorElement): boolean {
    const target = new URL(to.href);
    if (target.pathname !== window.location.pathname || target.hash === '') return false;
    const place = document.getElementById(decodeURIComponent(target.hash.slice(1)));
    if (!place) return false;
    // As following the link would have: the address names the place, and Back leaves it.
    if (target.hash !== window.location.hash) history.pushState(null, '', target.hash);
    // (The place may ask to be stopped short of, or passed: `scroll-margin-top`.)
    const margin = Number.parseFloat(getComputedStyle(place).scrollMarginTop) || 0;
    const top = place.getBoundingClientRect().top + window.scrollY - margin;
    page.hold(Math.min(runwayStart(), top));
    departure.reset();
    ownWay(pointer?.x ?? width / 2);
    travel = -leadsFor(true).in;
    for (const edge of edges) edge.rest();
    enter('leave');
    return true;
  }
  function go(to: HTMLAnchorElement) {
    if (arriveHere(to)) return;
    enter('held');
    // Under the cover, back to where the runway starts: that is where the browser will
    // bring the visitor back to, and from there the page can be left again. A page left
    // by a link stays where it is.
    page.hold(stays ? undefined : runwayStart());
    try {
      sessionStorage.setItem(HANDOVER, `${new URL(to.href).pathname}|${Date.now()}`);
    } catch {
      // Without storage the next page opens uncovered.
    }
    giveUp = window.setTimeout(() => {
      // The page is still here: the next one did not open. Let go of the window.
      if (phase === 'held' && !document.hidden) fallBack();
    }, GIVE_UP);
    // (A link may name a place on its page: the query goes before that.)
    const address = new URL(to.href);
    address.search ||= carriedSearch(window.location.search);
    window.location.assign(address.href);
  }
  function fallBack() {
    window.clearTimeout(giveUp);
    departure.reset();
    page.release();
    if (!stays) window.scrollTo({ top: runwayStart(), behavior: 'instant' });
    travel = edgeTravel(1, span, leadsFor(false));
    enter('recede');
    stage.wake();
  }

  /**
   * Where a wash that covers the window by itself is bound for. One that was on its way
   * up has an edge that rolls, and may trail: it goes as much further as that can be,
   * and the page changes as soon as the window is covered.
   */
  const floodEnd = () => edgeTravel(1, span, leadsFor(false)) + (ring ? 0 : PHYSICS[look].limit);

  /**
   * Follows a link under the wash, which covers the window by itself: from where the
   * link was clicked, or, if the wash is already on its way up, from where it is.
   *
   * @param least The least time it takes, in seconds, if not the usual.
   */
  function flood(to: HTMLAnchorElement, x: number, y: number, least?: number) {
    bound = to;
    covered = false;
    stays = phase === 'rest';
    bring(to);
    page.hold();
    prefetch(to.href);
    if (phase === 'rest' && look !== 'ribbons') {
      spreadFrom(x, y);
      floodFrom = -Math.min(leadsFor(false).in, DROP_START);
    } else {
      floodFrom = travel;
    }
    travel = floodFrom;
    floodIn = spillTime(floodEnd() - floodFrom, least);
    enter('flood');
    stage.wake();
  }
  // A plain click on a link the wash leads through. Anything else (a new tab, a
  // download, a click something else has dealt with) is the browser's.
  const onClick = (event: MouseEvent) => {
    if (phase !== 'rest' && phase !== 'cover') return;
    if (event.defaultPrevented || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link =
      event.target instanceof Element
        ? event.target.closest<HTMLAnchorElement>('a[data-wash]')
        : null;
    if (link?.origin !== window.location.origin) return;
    if (link.target !== '' && link.target !== '_self') return;
    event.preventDefault();
    // A link followed from the keyboard has no place of its own: its middle, then.
    const box = link.getBoundingClientRect();
    const byPointer = event.detail > 0;
    flood(
      link,
      byPointer ? event.clientX : box.left + box.width / 2,
      byPointer ? event.clientY : box.top + box.height / 2,
    );
  };
  document.addEventListener('click', onClick);

  // The page is left under a full cover: the browser's own page transition has nothing
  // to add, and would show the picture of this page a moment longer than the wash.
  const onSwap = (event: PageSwapEvent) => {
    if (phase === 'held') event.viewTransition?.skipTransition();
  };
  // Back to this page, as the browser kept it: still covered.
  const onShow = (event: PageTransitionEvent) => {
    if (event.persisted && phase === 'held') fallBack();
  };
  const onScroll = () => {
    // The page's own heading moves with the page.
    if (source !== label) stale = true;
    stage.wake();
  };
  window.addEventListener('pageswap', onSwap);
  window.addEventListener('pageshow', onShow);
  window.addEventListener('scroll', onScroll, { passive: true });
  stage.onPointer((sample) => {
    pointer = sample.inside && sample.type !== 'touch' ? { x: sample.x, y: sample.y } : undefined;
    if (phase !== 'rest') stage.wake();
  });

  // Build the shaders before the first frame: on a page that opens covered, that frame
  // has to be the full cover. With one letter, which builds the pools' as well; the
  // page's own heading replaces it at the first frame.
  title.pour([{ code: 0x48, x: 0, baseline: 0, size: 16 }], 16, 1, 0);
  lead.pour([{ code: hand ? HAND_CHARACTER : 0x48, x: 0, baseline: 0, size: 16 }], 16, 1, 0);
  await stage.renderer.compileAsync(scene, camera);

  /** Throws drops off the body's edge while it moves fast. */
  function throwDrops(delta: number) {
    // Ink has its own spatter, in the paper.
    if (inked) return;
    const leaving = phase === 'leave';
    if (speed < THROW_ABOVE * (leaving ? 0.6 : 1)) return;
    if (Math.random() > delta * THROW_RATE * Math.min(2, speed / 1500)) return;
    const along = 0.04 + Math.random() * 0.92;
    const way = wayAt(along);
    const body = edges[LAYERS - 1];
    const far = travel + (body?.at(along) ?? 0) + (leaving ? -16 : 4) + materials.base.value;
    const x = way.x + way.towardsX * far;
    const y = way.y + way.towardsY * far;
    if (leaving) {
      // Left behind, where they dry up.
      const drift = speed * 0.3;
      drops.add({
        x,
        y,
        radius: 5 + Math.random() * 10,
        speedX: way.towardsX * drift,
        speedY: way.towardsY * drift,
        pullX: 0,
        pullY: 0,
        shrink: 22 + Math.random() * 16,
      });
      return;
    }
    // Thrown ahead and a little aside, then pulled back in.
    const fling = Math.min(THROW_MOST, speed * (1.15 + Math.random() * 0.5));
    const aside = (Math.random() - 0.5) * 320;
    drops.add({
      x,
      y,
      radius: 8 + Math.random() * 15,
      speedX: way.towardsX * fling - way.towardsY * aside,
      speedY: way.towardsY * fling + way.towardsX * aside,
      pullX: -way.towardsX * THROW_PULL,
      pullY: -way.towardsY * THROW_PULL,
      shrink: 5,
    });
  }

  /** Moves each layer's edge and hands the shader the result. */
  function shape(delta: number, spread: number) {
    const side = sideNow();
    const near = pointer && onWay(pointer.x, pointer.y);
    const lead = Math.abs(speed);
    for (const [index, edge] of edges.entries()) {
      const film = films[index];
      // The films run ahead of the body as it comes in, and stay behind as it leaves.
      const place =
        travel + (film ? side * spread * Math.min(film.most, film.rest + lead * film.speed) : 0);
      const pattern = grain[index];
      const trail = film ? FILM_TRAIL : 1;
      // The pointer draws the edge to itself when it is close to it.
      const gap = near ? near.far - place : 0;
      const hold =
        near && Math.abs(gap) < PULL_REACH
          ? PULL * (1 - Math.max(0, Math.abs(gap) / PULL_REACH - 0.7) / 0.3) * (film ? 0.6 : 1)
          : 0;
      for (let i = 0; i < points; i++) {
        // A wash that spreads all the way round has no ends to its edge: it stays
        // level, or the two would not meet.
        if (ring) {
          targets[i] = 0;
          continue;
        }
        const share =
          look === 'ribbons'
            ? (bands[i] ?? 0)
            : 0.5 +
              0.3 * Math.sin(i * (pattern?.a ?? 0) + (pattern?.shift ?? 0) + time * 0.7) +
              0.2 * Math.sin(i * (pattern?.b ?? 0) - time * 1.1);
        let target = -speed * trail * (TRAIL.least + TRAIL.more * share);
        target += SWELL * Math.sin(i * 0.55 - time * 1.7 + index);
        if (near && hold > 0) {
          const apart = ((i / (points - 1) - near.along) * near.run) / PULL_WIDTH;
          const grip = hold * Math.exp(-apart * apart);
          target += (gap - target) * grip;
        }
        targets[i] = target;
      }
      edge.step(delta, targets);
      materials.travels.value.setComponent(index, place);
      for (let i = 0; i < points; i++) {
        materials.offsets.array[index * points + i] = edge.offsets[i] ?? 0;
      }
    }
  }

  return {
    resize(nextWidth, nextHeight) {
      width = nextWidth;
      height = nextHeight;
      camera.right = width;
      camera.bottom = height;
      camera.updateProjectionMatrix();
      sheetCorners.array.set([0, 0, 0, width, 0, 0, 0, height, 0, width, height, 0]);
      sheetCorners.needsUpdate = true;
      materials.size.value.set(width, height);
      materials.ratio.value = stage.pixelRatio;
      if (ring) spreadFrom(middle.x, middle.y);
      else ownWay();
      stale = true;
    },
    frame(delta) {
      time += delta;
      clock += delta;
      drawn++;
      const progress =
        next && runway ? runwayProgress(window.scrollY, scrollEnd(), runway.offsetHeight) : 0;

      if (phase === 'rest' || phase === 'cover') {
        // At the end of the runway the scroll has brought the wash as far as it can:
        // from there the wash covers the window by itself, if it does not yet.
        const verdict = departure.update(progress, covered || phase === 'cover');
        if (verdict === 'back') window.scrollTo({ top: runwayStart(), behavior: 'instant' });
        if (verdict === 'go' && next) {
          stays = false;
          if (covered) go(next);
          else flood(next, 0, 0, SETTLE_LEAST);
        }
      }
      if (phase === 'rest' && progress > 0) {
        bring(next);
        ownWay(pointer?.x ?? width / 2);
        front.value = start;
        front.velocity = 0;
        enter('cover');
      }
      if (progress > 0 && next && !fetched) {
        fetched = true;
        prefetch(next.href);
      }
      // The canvas now shows what the page's own cover did: that one can go.
      if (arriving && drawn === 3) delete root.dataset.wash;
      if (phase === 'hold' && (document.readyState === 'complete' || clock > HOLD_MOST)) {
        travel = -leadsFor(true).in;
        for (const edge of edges) edge.rest();
        enter('leave');
      }
      if (stale) place();

      // Where the body's edge is now.
      const before = travel;
      let spread = 0;
      if (phase === 'cover') {
        front.step(edgeTravel(progress, span, follows), delta);
        travel = front.value;
        spread = filmSpread((travel - start) / (span - start));
        if (progress === 0 && travel < start + 1 && edges.every((edge) => edge.settled)) {
          enter('rest');
        }
      } else if (phase === 'flood') {
        const share = clock / floodIn;
        travel = floodFrom + (floodEnd() - floodFrom) * spill(share);
        spread = filmSpread(share);
        // The window was covered at the last frame: the page can go.
        if (covered && bound) go(bound);
      } else if (phase === 'leave') {
        // Until the page's own cover has gone, the wash stays out of sight below the window.
        if (root.dataset.wash === 'in') clock = Math.min(clock, UNSEEN);
        const gone = clock / leaveIn;
        travel = edgeTravel(leaves(gone), span, leadsFor(true));
        spread = filmSpread(gone);
        if (gone >= 1) enter('rest');
      } else if (phase === 'recede') {
        const back = clock / recedeIn;
        travel = edgeTravel(1 - recedes(back), span, leadsFor(false));
        spread = filmSpread(1 - back);
        if (back >= 1) enter('rest');
      } else if (phase === 'held' || phase === 'hold') {
        // (A wash that went further to cover the window stays there.)
        travel = Math.max(
          Number.isFinite(travel) ? travel : 0,
          edgeTravel(1, span, leadsFor(false)),
        );
      }
      if (phase === 'rest') {
        if (ring) ownWay();
        bound = undefined;
        travel = start;
        speed = 0;
        drops.clear();
        for (const edge of edges) edge.rest();
        sheet.visible = false;
        lettering.visible = false;
        stage.renderer.render(scene, camera);
        setActive(false);
        letGo();
        page.release();
        return false;
      }
      // How far the heading still has to go, and how far the words before it have dissolved:
      // both by where the edge is. Under the wash it waits half-way down the
      // window; the wash takes it along as it leaves: it goes up as the edge goes.
      left = 1;
      lead.gone.value = 0;
      if (phase === 'leave') {
        const way = carryWay(
          onWay(middleOf(home), home.foot + drop).far,
          onWay(middleOf(home), home.top + (carries ? 0 : drop)).far,
          carries ? drop : 0,
          carry.reach,
          carry.tail,
          edgeTravel(1, span, leadsFor(true)),
        );
        if (carries) left = drop > 0 ? 1 - carriedBy(travel, way) : 0;
        // (Not where the page has the words itself: there they are taken home too.)
        lead.gone.value = wordsStay ? 0 : dissolvedBy(travel, way);
      }
      if (stale) read();
      // The page lays the heading out so (wash.css), and the canvas draws it so.
      const now = lay();
      const moved = Number.isFinite(before) && delta > 0 ? (travel - before) / delta : 0;
      speed += (moved - speed) * Math.min(1, delta / 0.05);

      const side = sideNow();
      materials.side.value = side;
      shape(delta, spread);
      const body = edges[LAYERS - 1];
      throwDrops(delta);
      drops.step(delta, (x, y) => {
        const point = onWay(x, y);
        return side * (travel + (body?.at(point.along) ?? 0) - point.far);
      });
      for (const [index, uniform] of materials.drops.entries()) {
        const drop = drops.drops[index];
        uniform.value.set(drop?.x ?? 0, drop?.y ?? 0, drop?.radius ?? 0, 0);
      }
      // Ribbons end in half circles, which have to clear the window as well.
      const ends = look === 'ribbons' ? width / points / 2 : 0;
      // Ink has to have settled as well: only then is the window one even colour.
      const settled = inked ? INK_BEHIND : 0;
      covered = side === 1 && travel + (body?.least ?? 0) - ends - settled > span + 4;
      materials.flow.value = time;

      // Coming in, the heading's letters set behind the edge, and have all set by the time
      // the window is covered. Leaving, they are type and stay so: all that happens to them
      // is that the wash goes, and takes them with it off the page's own heading.
      const leaving = phase === 'leave' || phase === 'hold';
      materials.leaving.value = leaving ? 1 : 0;
      for (const [type, box] of [
        [title, home],
        [lead, homeOfWords ?? home],
      ] as const) {
        const last = Math.max(
          ...[box.left, box.right].flatMap((x) =>
            [box.top, box.foot].map((y) => onWay(x, y + drop).far),
          ),
        );
        type.setting.value = Math.min(
          SET * type.em.value,
          Math.max(1, span - last + (inked ? INK_BEHIND : 0) - SET_SPARE),
        );
      }
      // The heading is drawn as the page lays it out: what was read in its own place,
      // moved down.
      const at = drawnAt(pivot, now, turned);
      lettering.rotation.z = turned ? Math.PI / 2 : 0;
      lettering.position.set(at.x, at.y, 0);
      materials.turn.value = turned ? 1 : 0;
      materials.lift.value.set(at.x, at.y);
      sheet.visible = true;
      lettering.visible = title.has;
      materials.leadShown.value = lead.has && lead.gone.value < 1 ? 1 : 0;
      stage.renderer.render(scene, camera);
      setActive(true);
      // Covered and waiting, nothing moves; otherwise the edge is alive.
      return phase !== 'held';
    },
    dispose() {
      window.clearTimeout(giveUp);
      letGo();
      page.release();
      window.removeEventListener('pageswap', onSwap);
      window.removeEventListener('pageshow', onShow);
      window.removeEventListener('scroll', onScroll);
      document.removeEventListener('click', onClick);
      delete root.dataset.washRunway;
      sheetGeometry.dispose();
      materials.sheet.dispose();
      lettering.geometry.dispose();
      materials.lettering.dispose();
      title.dispose();
      lead.dispose();
      texture.dispose();
      hand?.texture.dispose();
    },
  };
}
