/**
 * What the editor does to a case study, as changes to its JSON (src/content/projects):
 * each returns a new document and leaves the old one as it was, so that every step can
 * be undone. The shapes are the site's own (src/lib/schema.ts).
 */
import type { z } from 'astro/zod';
import type { panel, project } from '../../src/lib/schema.ts';
import { round, type Box } from './geometry.ts';

export type ProjectDoc = z.input<typeof project>;
export type PanelDoc = z.input<typeof panel>;
export type PanelType = PanelDoc['type'];

/** Which of a page's two layouts is being edited. */
export type Space = 'desktop' | 'phone';

/** The width of each layout's canvas, in its own units. */
export const CANVAS: Record<Space, number> = { desktop: 1024, phone: 320 };

/** Room left under the lowest panel when the page grows to hold it, in units. */
const FOOT: Record<Space, number> = { desktop: 110, phone: 40 };

/** Whether the phone layout is a canvas of its own (`phoneLayout`), not a column. */
export function phoneCanvas(doc: ProjectDoc): boolean {
  return doc.phoneLayout !== undefined;
}

/** Whether panels can be placed by hand in this layout: not in the phone's column. */
export function placeable(doc: ProjectDoc, space: Space): boolean {
  return space === 'desktop' || phoneCanvas(doc);
}

export function frameOf(item: PanelDoc, space: Space): Box | undefined {
  return space === 'desktop' ? item.frame : item.phoneFrame;
}

export function heightOf(doc: ProjectDoc, space: Space): number {
  return space === 'desktop' ? doc.height : (doc.phoneLayout?.height ?? 0);
}

export function withHeight(doc: ProjectDoc, space: Space, height: number): ProjectDoc {
  const tall = Math.max(100, Math.round(height));
  if (space === 'desktop') return { ...doc, height: tall };
  return doc.phoneLayout ? { ...doc, phoneLayout: { ...doc.phoneLayout, height: tall } } : doc;
}

/** The document with panel `index` replaced by `change(panel)`. */
export function withPanel(
  doc: ProjectDoc,
  index: number,
  change: (item: PanelDoc) => PanelDoc,
): ProjectDoc {
  return { ...doc, panels: doc.panels.map((item, at) => (at === index ? change(item) : item)) };
}

export function withFrame(doc: ProjectDoc, index: number, box: Box, space: Space): ProjectDoc {
  const [x, y, w, h] = round(box);
  return withPanel(doc, index, (item) =>
    space === 'desktop' ? { ...item, frame: [x, y, w, h] } : { ...item, phoneFrame: [x, y, w, h] },
  );
}

/** A copy of an object with one key set, or without it when `value` is undefined. */
export function withKey<T extends object>(object: T, key: string, value: unknown): T {
  const entries = Object.entries(object).filter(([name]) => name !== key);
  if (value !== undefined) entries.push([key, value]);
  return Object.fromEntries(entries) as T;
}

/** One field of a panel set, or removed when `value` is undefined. */
export function withField(doc: ProjectDoc, index: number, key: string, value: unknown) {
  return withPanel(doc, index, (item) =>
    // A field that is there keeps its place in the file.
    key in item && value !== undefined ? { ...item, [key]: value } : withKey(item, key, value),
  );
}

/** The page grown, never shrunk, until its lowest panel has room under it. */
export function fitHeight(doc: ProjectDoc, space: Space): ProjectDoc {
  let lowest = 0;
  for (const item of doc.panels) {
    const box = frameOf(item, space);
    if (box) lowest = Math.max(lowest, box[1] + box[3]);
  }
  const needed = Math.ceil(lowest + FOOT[space]);
  return needed > heightOf(doc, space) && placeable(doc, space)
    ? withHeight(doc, space, needed)
    : doc;
}

export function topLayer(doc: ProjectDoc): number {
  return doc.panels.reduce((top, item) => Math.max(top, item.layer), 0);
}

/**
 * The document with a new panel, on top of the others. On a page with a phone canvas
 * the panel is given a place there too, under what is already on it.
 */
export function addPanel(doc: ProjectDoc, item: PanelDoc): { doc: ProjectDoc; index: number } {
  let added: PanelDoc = { ...item, layer: topLayer(doc) + 1 };
  let next = doc;
  if (doc.phoneLayout && !added.phoneFrame) {
    let lowest = 0;
    for (const other of doc.panels) {
      if (other.phoneFrame) lowest = Math.max(lowest, other.phoneFrame[1] + other.phoneFrame[3]);
    }
    const [, , w, h] = added.frame;
    const width = CANVAS.phone - 32;
    const box: Box = [16, lowest + 24, width, Math.round((width * h) / w)];
    added = { ...added, phoneFrame: [box[0], box[1], box[2], box[3]] };
  }
  next = { ...next, panels: [...next.panels, added] };
  next = fitHeight(fitHeight(next, 'desktop'), 'phone');
  return { doc: next, index: next.panels.length - 1 };
}

export function removePanel(doc: ProjectDoc, index: number): ProjectDoc {
  return { ...doc, panels: doc.panels.filter((_, at) => at !== index) };
}

/** A copy of panel `index`, a little down and to the right of it. */
export function duplicatePanel(doc: ProjectDoc, index: number): { doc: ProjectDoc; index: number } {
  const item = doc.panels[index];
  if (!item) return { doc, index };
  const [x, y, w, h] = item.frame;
  const copy: PanelDoc = { ...structuredClone(item), frame: [x + 20, y + 20, w, h] };
  if (item.phoneFrame) {
    const [px, py, pw, ph] = item.phoneFrame;
    copy.phoneFrame = [px + 8, py + 8, pw, ph];
  }
  return addPanel(doc, copy);
}

export type Stacking = 'front' | 'forward' | 'backward' | 'back';

/** Panels from the lowest to the topmost, as the page stacks them. */
export function stack(doc: ProjectDoc): number[] {
  return doc.panels
    .map((item, index) => ({ layer: item.layer, index }))
    .sort((a, b) => a.layer - b.layer || a.index - b.index)
    .map((entry) => entry.index);
}

/** Panel `index` moved up or down the stack. The others keep their order. */
export function restack(doc: ProjectDoc, index: number, to: Stacking): ProjectDoc {
  const order = stack(doc);
  const from = order.indexOf(index);
  if (from < 0) return doc;
  const last = order.length - 1;
  const target =
    to === 'front'
      ? last
      : to === 'back'
        ? 0
        : Math.min(last, Math.max(0, from + (to === 'forward' ? 1 : -1)));
  if (target === from) return doc;
  order.splice(from, 1);
  order.splice(target, 0, index);
  const layers = new Map(order.map((panelIndex, place) => [panelIndex, place + 1]));
  return {
    ...doc,
    panels: doc.panels.map((item, at) => ({ ...item, layer: layers.get(at) ?? item.layer })),
  };
}

/**
 * A page's first state: a title and nothing on it. It has a phone canvas from the start,
 * so that what is put on it can be placed on phones as well (without one a phone shows the
 * panels in a column, and none can be moved).
 */
export function newProject(title: string, order: number): ProjectDoc {
  return {
    order,
    title,
    client: 'Client',
    category: 'Category',
    credits: ['role. creative direction'],
    height: 1400,
    phoneLayout: { height: 1000 },
    panels: [],
  };
}

export function newCopy(x: number, y: number): PanelDoc {
  return { type: 'copy', paragraphs: ['Text'], frame: [x, y, 480, 40], layer: 1 };
}

/** What a picture or a video added here has: the original's have travels of their own. */
const ADDED = { parallax: true } as const;

export function newImage(src: string, box: Box): PanelDoc {
  return {
    type: 'image',
    src,
    alt: '',
    frame: [box[0], box[1], box[2], box[3]],
    layer: 1,
    ...ADDED,
  };
}

export function newClip(src: string, poster: string | undefined, box: Box): PanelDoc {
  return {
    type: 'clip',
    src,
    label: 'Motion clip',
    ...(poster ? { poster } : {}),
    loop: true,
    autoplay: true,
    muted: true,
    frame: [box[0], box[1], box[2], box[3]],
    layer: 1,
    ...ADDED,
  };
}

/** A film: from Vimeo (its number), from a file of its own, or both. */
export function newFilm(
  from: { vimeo?: string; src?: string; poster?: string; duration?: number; label?: string },
  box: Box,
): PanelDoc {
  return {
    type: 'film',
    ...(from.vimeo ? { vimeo: from.vimeo } : {}),
    label: from.label ?? 'Film',
    ...(from.poster ? { poster: from.poster } : {}),
    ...(from.src ? { src: from.src } : {}),
    ...(from.duration ? { duration: from.duration } : {}),
    // A film from a file plays by itself, silently, and goes round, as every video of
    // the site's own does; one from Vimeo waits to be pressed.
    ...(from.src ? { autoplay: true, loop: true } : {}),
    frame: [box[0], box[1], box[2], box[3]],
    layer: 1,
    ...ADDED,
  };
}

/**
 * What an effect's switch (`parallax`, `tilt`, `rise`) has to say for a panel to show it,
 * or not to: nothing where the panel does so by itself, so that a switch turned there and
 * back leaves the file as it was.
 *
 * @param shows Whether a panel shows the effect (src/lib/panel-effects.ts).
 */
export function switched(
  item: PanelDoc,
  key: 'parallax' | 'tilt' | 'rise',
  on: boolean,
  shows: (item: PanelDoc) => boolean,
): boolean | undefined {
  return shows(withKey(item, key, undefined)) === on ? undefined : on;
}

/** What every kind of panel has: where it is, and on which screens. */
const PLACE = [
  'frame',
  'layer',
  'phoneOrder',
  'phoneOnly',
  'desktopOnly',
  'phoneAspect',
  'phoneFrame',
  'phoneAngle',
  'phoneLayer',
  'motion',
  'phoneMotion',
  'phonePan',
  'parallax',
  'tilt',
  'rise',
  'phoneFullHeight',
] as const;

/**
 * A clip made a film, or a film a clip, where it stands. `src` is the video's file in
 * the other kind's folder (a film's files are kept apart from the clips').
 */
export function converted(item: PanelDoc, src: string): PanelDoc {
  if (item.type !== 'clip' && item.type !== 'film') return item;
  const place = Object.fromEntries(
    PLACE.filter((key) => key in item).map((key) => [key, item[key]]),
  ) as Pick<PanelDoc, 'frame' | 'layer'>;
  const poster = item.poster ? { poster: item.poster } : {};
  return item.type === 'clip'
    ? {
        type: 'film',
        label: item.label,
        ...poster,
        src,
        autoplay: item.autoplay,
        loop: item.loop,
        ...place,
      }
    : {
        type: 'clip',
        src,
        label: item.label,
        ...poster,
        loop: true,
        autoplay: true,
        muted: true,
        ...place,
      };
}

/** The Vimeo number in what was typed or pasted: a number, or any vimeo.com address. */
export function vimeoId(text: string): string | undefined {
  const trimmed = text.trim();
  if (/^\d+$/.test(trimmed)) return trimmed;
  return /vimeo\.com\/(?:.*\/)?(\d+)/.exec(trimmed)?.[1];
}

/** Every `/media/…` path a value refers to, however deep. */
export function mediaIn(value: unknown, found = new Set<string>()): Set<string> {
  if (typeof value === 'string') {
    if (value.startsWith('/media/')) found.add(value);
  } else if (Array.isArray(value)) {
    for (const item of value) mediaIn(item, found);
  } else if (value && typeof value === 'object') {
    for (const item of Object.values(value)) mediaIn(item, found);
  }
  return found;
}

/** A slideshow of pictures. */
export function newSlides(images: readonly string[], box: Box): PanelDoc {
  return {
    type: 'slides',
    images: [...images],
    label: 'Slideshow',
    interval: 3,
    frame: [box[0], box[1], box[2], box[3]],
    layer: 1,
    ...ADDED,
  };
}

/** The panels a phone's column shows, from its top down: by their place in it, then in the file. */
export function phoneColumn(doc: ProjectDoc): number[] {
  return doc.panels
    .map((item, index) => ({
      index,
      order: item.phoneOrder ?? index + 1,
      hidden: item.desktopOnly,
    }))
    .filter((entry) => !entry.hidden)
    .sort((a, b) => a.order - b.order || a.index - b.index)
    .map((entry) => entry.index);
}

/**
 * Panel `index` moved in the phone's column to stand before panel `before` (at the end
 * when there is none). Every panel of the column is then numbered as it stands.
 */
export function phoneReorder(
  doc: ProjectDoc,
  index: number,
  before: number | undefined,
): ProjectDoc {
  const column = phoneColumn(doc).filter((entry) => entry !== index);
  const at = before === undefined ? -1 : column.indexOf(before);
  column.splice(at < 0 ? column.length : at, 0, index);
  const places = new Map(column.map((panel, place) => [panel, place + 1]));
  return {
    ...doc,
    panels: doc.panels.map((item, at_) => {
      const place = places.get(at_);
      return place === undefined || item.phoneOrder === place
        ? item
        : { ...item, phoneOrder: place };
    }),
  };
}
