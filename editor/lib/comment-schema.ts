/**
 * A comment: one frame of a page, held as it was, with the marks made on it (the README,
 * "Comments"). This is the record the editor keeps (`.editor/comments/<number>.json`) and
 * the shape its server holds every write to; the text an agent reads is written from it
 * (comment-text.ts).
 *
 * Lengths are window pixels from the window's top-left corner, as the frame was held: a
 * point is `[x, y]`, a box `[left, top, width, height]`. "Units" are the page's canvas
 * units, as in the content's `frame`.
 */
import { z } from 'astro/zod';

const point = z.tuple([z.number(), z.number()]);
const box = z.tuple([z.number(), z.number(), z.number(), z.number()]);
const words = z.string().max(4000);
const short = z.string().max(400);

/** The part of the content an element is drawn from: a rule of comment-source.ts, and its place. */
const source = z.strictObject({
  rule: short,
  index: z.number().int().nonnegative().optional(),
  /** Where the gallery's cards were dealt: the card whose place this one stood in, if not its own. */
  place: z.number().int().nonnegative().optional(),
});

/** An element of the page, said so that it can be found again, in the page and in the code. */
const described = z.strictObject({
  /** A selector that finds it, and nothing else, on the page as it was. */
  selector: z.string().max(1200),
  tag: short,
  classes: z.array(short).max(40),
  /** What a person would call it: “Panel 5, a clip”. */
  name: short,
  /** Its words, shortened. */
  text: z.string().max(600).optional(),
  /** The part of it that shows: what holds it may cut it off. */
  box,
  units: box.optional(),
  /** All of it, where only a part shows (a picture larger than its frame). */
  whole: box.optional(),
  /** What holds it, from the nearest outward: `div.panel-content`, `div.panel.panel-clip`. */
  within: z.array(short).max(12),
  attributes: z.record(short, z.string().max(600)).optional(),
  styles: z.record(short, short).optional(),
  source: source.optional(),
  /** Said of a point where nothing shows: the element is only what the point is inside. */
  ground: z.boolean().optional(),
});

/** What every mark has: a name of its own in the comment, and what was said. */
const said = { id: short, text: words };

const mark = z.discriminatedUnion('kind', [
  /** An element that was picked. `missing`: it was not on the page when the comment was last opened. */
  z.strictObject({
    kind: z.literal('element'),
    ...said,
    element: described,
    missing: z.boolean().optional(),
  }),
  /** A note put down at a point. */
  z.strictObject({ kind: z.literal('note'), ...said, at: point, over: described.optional() }),
  z.strictObject({
    kind: z.literal('arrow'),
    ...said,
    from: point,
    to: point,
    fromOver: described.optional(),
    toOver: described.optional(),
    /** Its head lies on the page's bare ground: what it reaches if it goes on, and how many px on. */
    aims: z.strictObject({ by: z.number(), over: described }).optional(),
  }),
  /** A box that was drawn: the parts of the page that lie in it, and what its corners and middle lie on. */
  z.strictObject({
    kind: z.literal('box'),
    ...said,
    box,
    holds: z.array(described).max(12),
    over: z.array(described).max(6).optional(),
  }),
  /** A drawing by hand: its strokes, and what they pass over. */
  z.strictObject({
    kind: z.literal('pen'),
    ...said,
    strokes: z.array(z.array(point).min(1).max(400)).min(1).max(60),
    over: z.array(described).max(12),
  }),
]);

/** A part of the page that was in the window, and how much of it. */
const seen = z.strictObject({
  name: short,
  selector: z.string().max(1200),
  box,
  units: box.optional(),
  /** The share of it the window showed, 0…1. */
  shown: z.number().min(0).max(1),
  text: z.string().max(200).optional(),
  source: source.optional(),
});

const frame = z.strictObject({
  /** The page's address on the site: `/moonments/`. */
  path: z
    .string()
    .regex(/^\/[^?#]*$/)
    .max(200),
  /** What followed the address, `?letters=stir` or nothing. */
  query: z.string().max(400),
  title: short,
  /** Which of the page's two layouts the window showed. */
  space: z.enum(['desktop', 'phone']),
  window: z.tuple([z.number().positive(), z.number().positive()]),
  scroll: z.number(),
  /** How far the page can be scrolled. */
  scrollMax: z.number(),
  /** Device pixels to a CSS pixel. */
  ratio: z.number().positive(),
  /** The canvas the page's parts are placed on: where it starts, and how many pixels a unit is. */
  canvas: z
    .strictObject({ selector: short, left: z.number(), top: z.number(), unit: z.number() })
    .optional(),
  /** How long the page had been open, in seconds. */
  seconds: z.number().nonnegative(),
  /** What the page's root said of itself (`data-wash`, `data-audio`…). */
  state: z.record(short, short),
  scenes: z
    .array(
      z.strictObject({
        name: short,
        state: short,
        backend: short.optional(),
        /** Whether its canvas was drawing over the page. */
        drawing: z.boolean(),
      }),
    )
    .max(24),
  /** Videos that were running, and how far in. */
  playing: z.array(z.strictObject({ name: short, src: short, seconds: z.number() })).max(24),
  /** Where the pointer was when the frame was held, and over what. */
  pointer: z.strictObject({ at: point, over: described.optional() }).optional(),
  inWindow: z.array(seen).max(60),
});

/**
 * A word in a comment's thread: from the person who made it, or from the agent that acts
 * on it. `does` is what it did to the comment: the agent marks it done with what it has
 * done, and a word from the person on a done comment opens it again.
 */
const message = z.strictObject({
  by: z.enum(['person', 'agent']),
  at: z.string(),
  text: words,
  does: z.enum(['done', 'reopened']).optional(),
});

/** What the editor's page sends: the frame and its marks. */
export const draft = z.strictObject({
  frame,
  marks: z.array(mark).min(1).max(80),
  status: z.enum(['open', 'done']).optional(),
});

/** A comment as it is kept. */
export const comment = z.strictObject({
  id: z.number().int().positive(),
  status: z.enum(['open', 'done']),
  /** When it was made and last changed, as ISO times. */
  made: z.string(),
  edited: z.string().optional(),
  frame,
  marks: z.array(mark).min(1).max(80),
  /** What was said of it since, the first word first. */
  thread: z.array(message).max(400).default([]),
});

export type Point = z.infer<typeof point>;
export type Rect = z.infer<typeof box>;
export type Source = z.infer<typeof source>;
export type Described = z.infer<typeof described>;
export type Mark = z.infer<typeof mark>;
export type MarkKind = Mark['kind'];
export type Seen = z.infer<typeof seen>;
export type Frame = z.infer<typeof frame>;
export type Draft = z.infer<typeof draft>;
export type Message = z.infer<typeof message>;
export type Comment = z.infer<typeof comment>;
