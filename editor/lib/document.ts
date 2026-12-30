/**
 * What the editor does to a case study, as changes to its JSON (src/content/projects):
 * each returns a new document and leaves the old one as it was, so that every step can
 * be undone. The shapes are the site's own (src/lib/schema.ts).
 */
import type { z } from 'astro/zod';
import { splitEmphasis } from '../../src/lib/rich-text.ts';
import type { panel, project } from '../../src/lib/schema.ts';
import { round, SMALLEST, type Box } from './geometry.ts';

export type ProjectDoc = z.input<typeof project>;
export type PanelDoc = z.input<typeof panel>;
export type PanelType = PanelDoc['type'];

/** Which of a page's two layouts is being edited. */
export type Space = 'desktop' | 'phone';

/** The width of each layout's canvas, in its own units. */
export const CANVAS: Record<Space, number> = { desktop: 1024, phone: 320 };

/** Room left under the lowest panel when the page grows to hold it, in units. */
const FOOT: Record<Space, number> = { desktop: 110, phone: 40 };

/** What a panel placed on the phone's canvas for it keeps clear: of its sides, and of what is above it. */
const PHONE_MARGIN = 16;
const PHONE_GAP = 24;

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

/** How far a panel is turned about its middle on a canvas, in degrees clockwise. */
export function angleOf(item: PanelDoc, space: Space): number {
  return (space === 'desktop' ? item.angle : item.phoneAngle) ?? 0;
}

export function withAngle(doc: ProjectDoc, index: number, degrees: number, space: Space) {
  const key = space === 'desktop' ? 'angle' : 'phoneAngle';
  return withField(doc, index, key, degrees === 0 ? undefined : degrees);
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
    const width = CANVAS.phone - 2 * PHONE_MARGIN;
    const box: Box = [PHONE_MARGIN, lowest + PHONE_GAP, width, Math.round((width * h) / w)];
    added = { ...added, phoneFrame: [box[0], box[1], box[2], box[3]] };
  }
  next = { ...next, panels: [...next.panels, added] };
  next = fitHeight(fitHeight(next, 'desktop'), 'phone');
  return { doc: next, index: next.panels.length - 1 };
}

/** The screens a panel can be shown on. */
export type Screens = 'all' | 'desktop' | 'phone';

/**
 * The screens a panel is shown on. One without a place on the phone's canvas is not on
 * it, whatever else it says: the page leaves it out there (`phone-unplaced`).
 */
export function screensOf(doc: ProjectDoc, item: PanelDoc): Screens {
  if (item.phoneOnly) return 'phone';
  return item.desktopOnly || (phoneCanvas(doc) && !item.phoneFrame) ? 'desktop' : 'all';
}

/**
 * A place on the phone's canvas for a panel that has none: as wide as the canvas within
 * its margins, in the proportions of its desktop frame. About `middle` (the middle of what
 * the window shows of that canvas) where that is known; else under what stands above it
 * on the desktop's page, which is where its turn in the story is. It may lie over what is
 * there: it is put where it can be found, and moved from there by hand.
 */
export function phonePlace(doc: ProjectDoc, index: number, middle?: number): Box | undefined {
  const item = doc.panels[index];
  if (!item || !doc.phoneLayout) return undefined;
  const [, top, w, h] = item.frame;
  const width = CANVAS.phone - 2 * PHONE_MARGIN;
  const height = Math.max(SMALLEST, Math.round((width * h) / w));
  if (middle !== undefined)
    return [PHONE_MARGIN, Math.max(0, Math.round(middle - height / 2)), width, height];
  let above: PanelDoc | undefined;
  for (const other of doc.panels) {
    if (other === item || other.phoneOnly || !other.phoneFrame || other.frame[1] > top) continue;
    if (!above || other.frame[1] > above.frame[1]) above = other;
  }
  const under = above?.phoneFrame ? above.phoneFrame[1] + above.phoneFrame[3] : 0;
  return [PHONE_MARGIN, Math.round(under + PHONE_GAP), width, height];
}

/** A panel given a place on the phone's canvas, if it has none and there is such a canvas. */
export function withPhonePlace(doc: ProjectDoc, index: number, middle?: number): ProjectDoc {
  if (doc.panels[index]?.phoneFrame) return doc;
  const box = phonePlace(doc, index, middle);
  return box ? fitHeight(withFrame(doc, index, box, 'phone'), 'phone') : doc;
}

/**
 * A panel shown on these screens. What is to be on phones gets a place on their canvas
 * if it has none (see `phonePlace`).
 */
export function withScreens(
  doc: ProjectDoc,
  index: number,
  screens: Screens,
  middle?: number,
): ProjectDoc {
  const desktop = withField(doc, index, 'desktopOnly', screens === 'desktop' ? true : undefined);
  const both = withField(desktop, index, 'phoneOnly', screens === 'phone' ? true : undefined);
  return screens === 'desktop' ? both : withPhonePlace(both, index, middle);
}

/** The three ways the site sets a text: its running copy, a pull quote, a note. */
export type TextStyle = 'copy' | 'quote' | 'note';

/**
 * The measures of the site's running copy and of its pull quotes, on the desktop's canvas
 * and on a phone's: the type's size in units, and its line height as a share of that. The
 * copy's are what every page of the original has; a phone's are also what the page sets
 * where a panel says nothing (case-study.css), so there they are left out of the file.
 * The original has no pull quote on phones: `phone` is this site's.
 */
export const MEASURES = {
  copy: { size: 30, leading: 1.5, phoneSize: 30, phoneLeading: 31 / 30 },
  quote: { size: 80, leading: 1, phoneSize: 40, phoneLeading: 1 },
} as const;

export function styleOf(item: PanelDoc): TextStyle {
  if (item.type !== 'copy') return 'copy';
  return item.pullquote ? 'quote' : item.note ? 'note' : 'copy';
}

/**
 * A text set as copy, as a pull quote or as a note. A pull quote is large: becoming one
 * the text takes its measures, and leaving it the copy's. A note is the copy in grey, at
 * whatever size it has.
 */
export function withStyle(doc: ProjectDoc, index: number, style: TextStyle): ProjectDoc {
  return withPanel(doc, index, (item) => {
    if (item.type !== 'copy') return item;
    const was = styleOf(item);
    if (was === style) return item;
    let next: PanelDoc = withKey(item, 'pullquote', style === 'quote' ? true : undefined);
    next = withKey(next, 'note', style === 'note' ? true : undefined);
    if (style === 'quote') return { ...next, ...MEASURES.quote };
    if (was !== 'quote') return next;
    for (const key of ['size', 'phoneSize', 'phoneLeading']) next = withKey(next, key, undefined);
    return { ...next, leading: MEASURES.copy.leading };
  });
}

/** Which of a text's two wordings a canvas shows: a phone's own, where it has one. */
export function wordingOf(item: PanelDoc, space: Space): 'paragraphs' | 'phoneParagraphs' {
  return space === 'phone' && item.type === 'copy' && item.phoneParagraphs !== undefined
    ? 'phoneParagraphs'
    : 'paragraphs';
}

/** Whether any of a text's words are highlighted, in the wording a canvas shows. */
export function highlighted(item: PanelDoc, space: Space): boolean {
  if (item.type !== 'copy') return false;
  const paragraphs = item[wordingOf(item, space)] ?? [];
  return paragraphs.some((paragraph) => splitEmphasis(paragraph).some((part) => part.emphasis));
}

/** A text with no word of it highlighted, in the wording a canvas shows. */
export function withoutHighlights(doc: ProjectDoc, index: number, space: Space): ProjectDoc {
  return withPanel(doc, index, (item) => {
    if (item.type !== 'copy') return item;
    const field = wordingOf(item, space);
    const plain = (item[field] ?? []).map((paragraph) =>
      splitEmphasis(paragraph)
        .map((part) => part.text)
        .join(''),
    );
    return { ...item, [field]: plain };
  });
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

/** A text starts as the site's running copy: a line of it is 45 units tall. */
export function newCopy(x: number, y: number): PanelDoc {
  return {
    type: 'copy',
    paragraphs: ['Text'],
    frame: [x, y, 480, 45],
    layer: 1,
    leading: MEASURES.copy.leading,
  };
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
  'angle',
  'phoneAngle',
  'phoneLayer',
  'motion',
  'phoneMotion',
  'phonePan',
  'radius',
  'phoneRadius',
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
