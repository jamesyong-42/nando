/**
 * The home gallery (src/data/home.json) for the editor: its featured cards are placed on
 * a canvas as a case study's panels are, so the editor shows them to its page as panels
 * (`sheet`), and writes what is done to them back to the cards.
 */
import type { z } from 'astro/zod';
import type { contact, home, identity } from '../../src/lib/schema.ts';
import type { ProjectDoc, Space } from './document.ts';
import { round, type Box } from './geometry.ts';

export type HomeDoc = z.input<typeof home>;
export type CardDoc = HomeDoc['featured'][number];
export type RowDoc = HomeDoc['archive'][number];
export type IdentityDoc = z.input<typeof identity>;
export type ContactDoc = z.input<typeof contact>;

/** The site's data files the editor changes, by name: `src/data/<name>.json`. */
export type DataName = 'home' | 'identity' | 'contact' | 'effects' | 'colours';

/** The gallery as a canvas of panels: one for each card, in the cards' order. */
export function sheet(doc: HomeDoc): ProjectDoc {
  return {
    order: 1,
    title: 'Gallery',
    client: '',
    category: '',
    credits: [],
    height: doc.height,
    phoneLayout: { height: doc.phoneHeight },
    rules: doc.rules,
    panels: doc.featured.map((card) => ({
      type: 'clip',
      src: card.src,
      poster: card.poster,
      label: card.title,
      loop: true,
      autoplay: true,
      muted: true,
      frame: card.frame,
      phoneFrame: card.phoneFrame,
      layer: 1,
      ...(card.desktopOnly ? { desktopOnly: true } : {}),
    })),
  };
}

export function withCard(doc: HomeDoc, index: number, change: (card: CardDoc) => CardDoc): HomeDoc {
  return { ...doc, featured: doc.featured.map((card, at) => (at === index ? change(card) : card)) };
}

export function withCardFrame(doc: HomeDoc, index: number, box: Box, space: Space): HomeDoc {
  const [x, y, w, h] = round(box);
  return withCard(doc, index, (card) =>
    space === 'desktop' ? { ...card, frame: [x, y, w, h] } : { ...card, phoneFrame: [x, y, w, h] },
  );
}

export function withGalleryHeight(doc: HomeDoc, space: Space, height: number): HomeDoc {
  const tall = Math.max(100, Math.round(height));
  return space === 'desktop' ? { ...doc, height: tall } : { ...doc, phoneHeight: tall };
}

/** The gallery without a card. It keeps one: the site needs a card to open with. */
export function withoutCard(doc: HomeDoc, index: number): HomeDoc {
  if (doc.featured.length < 2) return doc;
  return { ...doc, featured: doc.featured.filter((_, at) => at !== index) };
}

/** On phones the cards are all of one size, in one column. */
const PHONE_CARD = { left: 20, width: 280, height: 480, apart: 110 } as const;

const lowest = (boxes: readonly (Box | undefined)[]) =>
  boxes.reduce((low, box) => (box ? Math.max(low, box[1] + box[3]) : low), 0);

/**
 * The gallery with a new card for a project, at `box` on the desktop's canvas and under
 * the other cards on the phone's. Both canvases grow to hold it.
 */
export function addCard(
  doc: HomeDoc,
  card: { project: string; title: string; src: string; poster: string },
  box: Box,
): { doc: HomeDoc; index: number } {
  const phoneFrame: [number, number, number, number] = [
    PHONE_CARD.left,
    Math.round(lowest(doc.featured.map((other) => other.phoneFrame)) + PHONE_CARD.apart),
    PHONE_CARD.width,
    PHONE_CARD.height,
  ];
  const added: CardDoc = {
    ...card,
    frame: [box[0], box[1], box[2], box[3]],
    phoneFrame,
    radius: 0,
  };
  return {
    doc: {
      ...doc,
      featured: [...doc.featured, added],
      height: Math.max(doc.height, Math.ceil(box[1] + box[3] + 60)),
      phoneHeight: Math.max(doc.phoneHeight, phoneFrame[1] + phoneFrame[3] + 40),
    },
    index: doc.featured.length,
  };
}

/** The archive with a new row for a project, under the last on the phone's canvas. */
export function addRow(
  doc: HomeDoc,
  row: { project: string; title: string; poster: string },
): HomeDoc {
  const last = doc.archive.at(-1)?.phoneFrame;
  const phoneFrame: [number, number, number, number] = last
    ? [last[0], last[1] + last[3] + 8, last[2], last[3]]
    : [16, Math.round(doc.phoneHeight - 60), 288, 40];
  return {
    ...doc,
    archive: [...doc.archive, { ...row, phoneFrame }],
    phoneHeight: Math.max(doc.phoneHeight, phoneFrame[1] + phoneFrame[3] + 40),
  };
}

/**
 * A row moved up or down the archive. On phones each row has a place of its own: the
 * rows keep the places and change what stands in them.
 */
export function moveRow(doc: HomeDoc, index: number, by: -1 | 1): HomeDoc {
  const to = index + by;
  const row = doc.archive[index];
  const other = doc.archive[to];
  if (!row || !other) return doc;
  return {
    ...doc,
    archive: doc.archive.map((entry, at) =>
      at === index
        ? { ...other, phoneFrame: row.phoneFrame }
        : at === to
          ? { ...row, phoneFrame: other.phoneFrame }
          : entry,
    ),
  };
}

/** The archive without a row; the rows under it move up into its place on phones. */
export function withoutRow(doc: HomeDoc, index: number): HomeDoc {
  const frames = doc.archive.map((row) => row.phoneFrame);
  const kept = doc.archive.filter((_, at) => at !== index);
  return {
    ...doc,
    archive: kept.map((row, at) => ({ ...row, phoneFrame: frames[at] ?? row.phoneFrame })),
  };
}
