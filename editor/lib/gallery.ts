/**
 * The home gallery (src/data/home.json) for the editor: its featured cards are placed on
 * a canvas as a case study's panels are, so the editor shows them to its page as panels
 * (`sheet`), and writes what is done to them back to the cards.
 */
import type { z } from 'astro/zod';
import { CARD, COLUMNS, PHONE_APART, phoneListTop, PITCH } from '../../src/lib/gallery.ts';
import type { contact, home, identity } from '../../src/lib/schema.ts';
import { withKey, type PanelDoc, type ProjectDoc, type Space } from './document.ts';
import { overlaps, round, type Box } from './geometry.ts';

export type HomeDoc = z.input<typeof home>;
export type CardDoc = HomeDoc['featured'][number];
export type RowDoc = HomeDoc['archive'][number];
export type IdentityDoc = z.input<typeof identity>;
export type ContactDoc = z.input<typeof contact>;

/** The site's data files the editor changes, by name: `src/data/<name>.json`. */
export type DataName = 'home' | 'identity' | 'contact' | 'works' | 'effects' | 'colours';

/** The gallery as a canvas of panels: one for each card, in the cards' order. */
export function sheet(doc: HomeDoc): ProjectDoc {
  return {
    order: 1,
    title: 'Gallery',
    client: '',
    category: '',
    credits: [],
    height: doc.height,
    phoneLayout: { height: phoneListTop(doc) },
    rules: doc.rules,
    panels: doc.featured.map((card): PanelDoc => {
      const place = {
        frame: card.frame,
        phoneFrame: card.phoneFrame,
        layer: 1,
        ...(card.desktopOnly ? { desktopOnly: true } : {}),
      };
      return card.src
        ? {
            type: 'clip',
            src: card.src,
            poster: card.poster,
            label: card.title,
            loop: true,
            autoplay: true,
            muted: true,
            ...place,
          }
        : { type: 'image', src: card.poster, alt: '', ...place };
    }),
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

/** The desktop's canvas made this tall. A phone's is as tall as its cards need. */
export function withGalleryHeight(doc: HomeDoc, height: number): HomeDoc {
  return { ...doc, height: Math.max(100, Math.round(height)) };
}

/** The gallery without a card. It keeps one: the site needs a card to open with. */
export function withoutCard(doc: HomeDoc, index: number): HomeDoc {
  if (doc.featured.length < 2) return doc;
  return { ...doc, featured: doc.featured.filter((_, at) => at !== index) };
}

/** On phones the cards are all of one size, in one column. */
const PHONE_CARD = { left: 20, width: 280, height: 480 } as const;

/** The smaller of the two roundings the cards have: a new card's. */
const RADIUS = 5;

/** How tall a row of the list is on the desktop's canvas (its type in gallery.css). */
const ROW = 80;

const bottom = (box: Box) => box[1] + box[3];

const lowest = (boxes: readonly (Box | undefined)[]) =>
  boxes.reduce((low, box) => (box ? Math.max(low, bottom(box)) : low), 0);

const onPhones = (card: CardDoc) => !card.desktopOnly;
const deskBoxes = (doc: HomeDoc) => doc.featured.map((card) => card.frame);
const phoneBoxes = (doc: HomeDoc) => doc.featured.filter(onPhones).map((card) => card.phoneFrame);

const tidy = (value: number) => Math.round(value * 100) / 100;

/**
 * The gallery with other cards. What stands under the lowest of them on the desktop's
 * canvas (the list, the page's end) keeps its distance from it, up or down.
 */
function withCards(doc: HomeDoc, featured: CardDoc[]): HomeDoc {
  const next = { ...doc, featured };
  const desk = lowest(deskBoxes(next)) - lowest(deskBoxes(doc));
  return {
    ...next,
    archiveTop: tidy(doc.archiveTop + desk),
    height: tidy(doc.height + desk),
  };
}

/** What a project's card or row is made of where it never had one. */
export interface Face {
  poster: string;
  src?: string | undefined;
}

/**
 * The gallery with a new card for a project: in the next free place of the grid on the
 * desktop's canvas, and under the other cards on the phone's. What is under the cards makes
 * room for it.
 */
export function addCard(
  doc: HomeDoc,
  card: Face & { project: string; title: string },
): { doc: HomeDoc; index: number } {
  const { src, ...rest } = card;
  const added: CardDoc = {
    ...rest,
    ...(src ? { src } : {}),
    frame: freePlace(doc),
    phoneFrame: [
      PHONE_CARD.left,
      Math.round(lowest(phoneBoxes(doc)) + PHONE_APART),
      PHONE_CARD.width,
      PHONE_CARD.height,
    ],
    radius: RADIUS,
  };
  return { doc: withCards(doc, [...doc.featured, added]), index: doc.featured.length };
}

/** Where a new card goes on the desktop's canvas: under the column that ends soonest. */
function freePlace(doc: HomeDoc): [number, number, number, number] {
  const { width, height } = CARD;
  const [first] = COLUMNS.map((left): [number, number, number, number] => {
    const above = deskBoxes(doc).filter((box) => box[0] < left + width && left < box[0] + box[2]);
    return [left, Math.round(lowest(above) + PITCH - height), width, height];
  }).sort((a, b) => a[1] - b[1]);
  return first ?? [COLUMNS[0], 0, width, height];
}

/** The archive with a row for a project, under the last: on phones the list flows. */
export function addRow(
  doc: HomeDoc,
  row: Face & Pick<RowDoc, 'project' | 'title' | 'crop'>,
): HomeDoc {
  const { src, ...rest } = row;
  return {
    ...doc,
    archive: [...doc.archive, { ...rest, ...(src ? { src } : {}) }],
    height: tidy(doc.height + ROW),
  };
}

/** A row moved up or down the archive. */
export function moveRow(doc: HomeDoc, index: number, by: -1 | 1): HomeDoc {
  const row = doc.archive[index];
  const other = doc.archive[index + by];
  if (!row || !other) return doc;
  return {
    ...doc,
    archive: doc.archive.map((entry) => (entry === row ? other : entry === other ? row : entry)),
  };
}

/** The archive without a row, and the page that much shorter. */
export function withoutRow(doc: HomeDoc, index: number): HomeDoc {
  if (!doc.archive[index]) return doc;
  return {
    ...doc,
    archive: doc.archive.filter((_, at) => at !== index),
    height: tidy(doc.height - ROW),
  };
}

/**
 * Where a project stands on the site:
 * - `card`: among the gallery's cards (one of them, or more);
 * - `list`: in the list under the cards;
 * - `index`: in neither, but it has its page, in the project index and between the others;
 * - `off`: nowhere. It has no page on the site; the editor keeps it.
 */
export type Standing = 'card' | 'list' | 'index' | 'off';

export function standing(doc: HomeDoc, project: string): Standing {
  const its = (entry: { project: string }) => entry.project === project;
  if (doc.off?.includes(project)) return 'off';
  if (doc.featured.some(its)) return 'card';
  return doc.archive.some(its) ? 'list' : 'index';
}

type Aside = NonNullable<HomeDoc['aside']>;

/** The document with these things put aside; without the key where there are none. */
function keeping(doc: HomeDoc, { featured, archive }: Aside): HomeDoc {
  const some = featured.length + archive.length > 0;
  return withKey(doc, 'aside', some ? { featured, archive } : undefined);
}
const asideOf = (doc: HomeDoc): Aside => doc.aside ?? { featured: [], archive: [] };

/** `card` where `place` stands on the desktop's canvas. */
const at = (card: CardDoc, place: CardDoc): CardDoc => ({ ...card, frame: place.frame });

/**
 * The gallery without a card, which is put aside. The places are the design, and stay: the
 * lowest of them is given up, and the card that stood there takes the one left free (on
 * phones, where they are one column, each card under it moves up by one). The card put
 * aside holds the places that were given up for it.
 */
function cardAside(doc: HomeDoc, index: number): HomeDoc {
  const gone = doc.featured[index];
  if (!gone || doc.featured.length < 2) return doc;
  const last = doc.featured.reduce((low, card) =>
    bottom(card.frame) > bottom(low.frame) ? card : low,
  );
  let put = at(gone, last);
  let cards = doc.featured.map((card) => (card === last ? at(card, gone) : card));
  if (onPhones(gone)) {
    const column = doc.featured.filter(onPhones).sort((a, b) => a.phoneFrame[1] - b.phoneFrame[1]);
    const from = column.indexOf(gone);
    const above = new Map(
      column.slice(from + 1).map((card, i) => [doc.featured.indexOf(card), column[from + i]]),
    );
    cards = cards.map((card, i) => {
      const place = above.get(i);
      return place ? { ...card, phoneFrame: place.phoneFrame } : card;
    });
    put = { ...put, phoneFrame: column.at(-1)?.phoneFrame ?? gone.phoneFrame };
  }
  const aside = asideOf(doc);
  return keeping(
    withCards(
      doc,
      cards.filter((_, i) => i !== index),
    ),
    { ...aside, featured: [...aside.featured, put] },
  );
}

/**
 * The gallery with a card that was put aside, in the highest of the places that were given
 * up: the next one goes under it, whatever the order they come back in. Where something
 * else stands there by now, it gets a new place.
 */
function cardBack(doc: HomeDoc, card: CardDoc): HomeDoc {
  const aside = asideOf(doc);
  const highest = (cards: CardDoc[], top: (one: CardDoc) => number) =>
    cards.reduce((high, one) => (top(one) < top(high) ? one : high), card);
  const desk = highest(aside.featured, (one) => one.frame[1]);
  const phone = onPhones(card)
    ? highest(aside.featured.filter(onPhones), (one) => one.phoneFrame[1])
    : card;
  // Whoever held the place it takes holds its own from now on.
  const rest = aside.featured
    .filter((one) => one !== card)
    .map((one) => {
      const placed = one === desk ? at(one, card) : one;
      return one === phone ? { ...placed, phoneFrame: card.phoneFrame } : placed;
    });
  let back: CardDoc = { ...at(card, desk), phoneFrame: phone.phoneFrame };
  if (deskBoxes(doc).some((box) => overlaps(box, back.frame))) {
    back = { ...back, frame: freePlace(doc) };
  }
  if (onPhones(back) && phoneBoxes(doc).some((box) => overlaps(box, back.phoneFrame))) {
    const [x, , w, h] = back.phoneFrame;
    back = { ...back, phoneFrame: [x, Math.round(lowest(phoneBoxes(doc)) + PHONE_APART), w, h] };
  }
  return keeping(withCards(doc, [...doc.featured, back]), { ...aside, featured: rest });
}

/** The first picture a project's page has to show it by, with the loop it is the poster of. */
export function faceOf(doc: ProjectDoc): Face | undefined {
  const faces = doc.panels.flatMap((item): (Face & { loops: boolean })[] => {
    if (item.type === 'clip' && item.poster) {
      return [{ poster: item.poster, src: item.src, loops: true }];
    }
    if (item.type === 'film' && item.poster) return [{ poster: item.poster, loops: false }];
    if (item.type === 'image' && !/\.(svg|gif)$/i.test(item.src)) {
      return [{ poster: item.src, loops: false }];
    }
    return [];
  });
  const face = faces.find((one) => one.loops) ?? faces[0];
  return face && { poster: face.poster, ...(face.src ? { src: face.src } : {}) };
}

/** What a project is shown by in the gallery, or was: enough to make its card or its row from. */
export function faceIn(doc: HomeDoc, project: string): Face | undefined {
  const aside = asideOf(doc);
  const entry = [...doc.featured, ...aside.featured, ...doc.archive, ...aside.archive].find(
    (one) => one.project === project,
  );
  return entry && { poster: entry.poster, ...(entry.src ? { src: entry.src } : {}) };
}

/**
 * The gallery with a project put somewhere else on the site (`Standing`). Its cards and its
 * rows are put aside where it leaves, and are what comes back; where it never had one, it
 * is made from `face`. Throws, in words for the person editing, where that cannot be done.
 */
export function stand(
  doc: HomeDoc,
  project: { slug: string; title: string },
  to: Standing,
  face: Face | undefined = faceIn(doc, project.slug),
): HomeDoc {
  const its = (entry: { project: string }) => entry.project === project.slug;
  if (standing(doc, project.slug) === to) return doc;
  if (to !== 'card' && doc.featured.every(its)) {
    throw new Error('The gallery keeps its last card: give another project one first.');
  }
  const off = (doc.off ?? []).filter((slug) => slug !== project.slug);
  if (to === 'off') off.push(project.slug);
  let next: HomeDoc = withKey(doc, 'off', off.length > 0 ? off : undefined);

  if (to !== 'card') {
    for (let i = next.featured.findIndex(its); i >= 0; i = next.featured.findIndex(its)) {
      next = cardAside(next, i);
    }
  }
  if (to !== 'list') {
    for (let i = next.archive.findIndex(its); i >= 0; i = next.archive.findIndex(its)) {
      const row = next.archive[i];
      const aside = asideOf(next);
      next = withoutRow(next, i);
      if (row) next = keeping(next, { ...aside, archive: [...aside.archive, row] });
    }
  }

  const { title, slug } = project;
  const missing = () =>
    new Error(`“${title}” has no picture yet to show it by: put one on its page first.`);
  if (to === 'card') {
    const kept = asideOf(next).featured.filter(its);
    if (kept.length === 0) {
      if (!face) throw missing();
      next = addCard(next, { project: slug, title, ...face }).doc;
    }
    for (const card of kept) {
      // (Each return moves places among those still aside: it is found again by what it is.)
      const now = asideOf(next).featured.find((one) => its(one) && one.src === card.src);
      if (now) next = cardBack(next, now);
    }
  }
  if (to === 'list') {
    const aside = asideOf(next);
    const kept = aside.archive.filter(its);
    if (kept.length === 0) {
      if (!face) throw missing();
      next = addRow(next, { project: slug, title: title.toUpperCase(), ...face });
    }
    for (const row of kept) next = addRow(next, row);
    if (kept.length > 0) {
      next = keeping(next, { ...aside, archive: aside.archive.filter((one) => !its(one)) });
    }
  }
  return next;
}
