/**
 * The portfolio's data model. Every JSON file under src/content and src/data is
 * validated against these schemas at build time, and scripts/media.ts reuses them.
 */
import { z } from 'astro/zod';
import { isColour, refusal } from './colours.ts';
import { EFFECTS, type EffectName } from './effects.ts';

/** `[left, top, width, height]` on a layout canvas (1024 units wide on desktop, 320 on phones). */
export const rectangle = z.tuple([
  z.number(),
  z.number(),
  z.number().positive(),
  z.number().positive(),
]);

/** A file in `public/media/`, referenced by its URL path. */
export const mediaPath = z.string().startsWith('/media/');

/**
 * Scroll-linked motion, in canvas units and degrees. A case study's panels travel as the
 * original's do (src/scripts/lib/phone-motion.ts, on both canvases); the gallery's cards
 * by src/scripts/motion.ts, which reads only the first six.
 */
export const motion = z.strictObject({
  x: z.number().optional(),
  y: z.number().optional(),
  scale: z.number().optional(),
  rotate: z.number().optional(),
  speed: z.number().optional(),
  offset: z.number().optional(),
  /** Where the size and the angle start from (100 and 0 otherwise). */
  fromScale: z.number().optional(),
  fromRotate: z.number().optional(),
  /**
   * The travel starts as the panel's top meets the middle or the top of the window
   * (its bottom otherwise).
   */
  at: z.enum(['center', 'top']).optional(),
  /** The travel is eased fast, then slow (slow, fast, slow otherwise). */
  ease: z.enum(['out']).optional(),
  /** The panel fades in over its travel. */
  fade: z.boolean().optional(),
});

const position = z.strictObject({
  frame: rectangle,
  layer: z.number(),
  phoneOrder: z.number().int().positive().optional(),
  phoneOnly: z.boolean().optional(),
  desktopOnly: z.boolean().optional(),
  phoneAspect: z.number().positive().optional(),
  phoneFrame: rectangle.optional(),
  /**
   * Turned about its middle, in degrees clockwise: on the desktop's canvas, and on a
   * phone's. A turned panel is left to the page: see `turned()` in src/lib/panel-effects.ts.
   */
  angle: z.number().optional(),
  phoneAngle: z.number().optional(),
  phoneLayer: z.number().optional(),
  motion: motion.optional(),
  /** The same on a phone canvas, in its units; see src/scripts/phone-motion.ts. */
  phoneMotion: motion.optional(),
  /** On a phone canvas: goes this far sideways and back, for ever, `seconds` each way. */
  phonePan: z.strictObject({ x: z.number(), seconds: z.number().positive() }).optional(),
  /**
   * How far the corners are rounded, in canvas units (the desktop's, and a phone canvas's
   * in its own). Without it a picture has the original's two and anything else none; see
   * src/lib/corners.ts, which also leaves alone what is as wide as its canvas.
   */
  radius: z.number().nonnegative().optional(),
  /** The corners on a phone canvas, where they are not to be `radius`. */
  phoneRadius: z.number().nonnegative().optional(),
});

/**
 * How a picture or a video answers the scroll and the pointer: a switch each. One that is
 * left out is as src/lib/panel-effects.ts has it.
 */
const lively = position.extend({
  /**
   * It travels with the scroll: by its `motion` and `phoneMotion`, or gently where it has
   * none. Left out, only a panel with such a travel does; false stands it at its frame.
   */
  parallax: z.boolean().optional(),
  /** It leans under the pointer. Left out, it does wherever it can. */
  tilt: z.boolean().optional(),
  /** It comes up a little as it appears. Left out, it does unless its travel is an arrival. */
  rise: z.boolean().optional(),
  /**
   * On a phone canvas it is at least as tall as the window, whatever the phone: where the
   * window is taller than its `phoneFrame`, it reaches as far beyond it above as below.
   */
  phoneFullHeight: z.literal(true).optional(),
});

export const panel = z.discriminatedUnion('type', [
  position.extend({
    type: z.literal('copy'),
    paragraphs: z.array(z.string()),
    phoneParagraphs: z.array(z.string()).optional(),
    /** On a phone canvas the copy is set in Georgia, as two of the original's are. */
    phoneSerif: z.boolean().optional(),
    /** On a phone canvas: the type's size in its units (30 otherwise), and its line height as a share of that (31/30 otherwise). */
    phoneSize: z.number().positive().optional(),
    phoneLeading: z.number().positive().optional(),
    size: z.number().optional(),
    pullquote: z.boolean().optional(),
    /** Set in grey: a note under the work, not part of its story. */
    note: z.boolean().optional(),
    leading: z.number().optional(),
    align: z.enum(['left', 'center', 'right']).optional(),
  }),
  lively.extend({
    type: z.literal('image'),
    src: mediaPath,
    alt: z.string(),
    phoneSrc: mediaPath.optional(),
    crop: rectangle.optional(),
    phoneCrop: rectangle.optional(),
  }),
  lively.extend({
    type: z.literal('film'),
    /**
     * A film plays from its own file (`src`) once that is there, and from Vimeo
     * (`vimeo`, the film's number) until then. It needs one of the two; see `project`.
     */
    vimeo: z.string().regex(/^\d+$/).optional(),
    label: z.string(),
    poster: mediaPath.optional(),
    src: mediaPath.optional(),
    sourceUrl: z.url().optional(),
    duration: z.number().positive().optional(),
    autoplay: z.boolean().default(false),
    loop: z.boolean().default(false),
  }),
  lively.extend({
    type: z.literal('clip'),
    src: mediaPath,
    label: z.string(),
    poster: mediaPath.optional(),
    phoneSrc: mediaPath.optional(),
    phonePoster: mediaPath.optional(),
    loop: z.boolean(),
    autoplay: z.boolean(),
    muted: z.boolean(),
  }),
  lively.extend({
    type: z.literal('slides'),
    images: z.array(mediaPath).min(1),
    label: z.string(),
    interval: z.number().positive(),
  }),
  lively.extend({
    type: z.literal('sequence'),
    src: mediaPath,
    poster: mediaPath,
    label: z.string(),
    frames: z.number().int().positive(),
  }),
]);

/** One case study: src/content/projects/<slug>.json. */
export const project = z
  .strictObject({
    title: z.string(),
    order: z.number().int(),
    height: z.number().positive(),
    client: z.string(),
    category: z.string(),
    credits: z.array(z.string()),
    draggableCategory: z.boolean().optional(),
    /** The category is set against the right edge of the canvas, not at the start of its column. */
    categoryRight: z.boolean().optional(),
    /** Plain blocks of colour behind the panels of the desktop canvas. */
    blocks: z
      .array(
        z.strictObject({
          frame: rectangle,
          color: z.string().regex(/^#[0-9a-f]{6}$/i),
          layer: z.number(),
        }),
      )
      .optional(),
    phoneLayout: z
      .strictObject({
        height: z.number().positive(),
        /** Ruled lines: `[left, top, width]` each. */
        rules: z.array(z.tuple([z.number(), z.number(), z.number().positive()])).optional(),
        /** Plain blocks of colour behind the panels. */
        blocks: z
          .array(
            z.strictObject({
              frame: rectangle,
              color: z.string().regex(/^#[0-9a-f]{6}$/i),
              layer: z.number(),
            }),
          )
          .optional(),
      })
      .optional(),
    titleBreaks: z.array(z.string()).optional(),
    awards: z.array(z.string()).optional(),
    rules: z.array(z.number()).optional(),
    panels: z.array(panel),
  })
  .superRefine((value, context) => {
    value.panels.forEach((item, index) => {
      if (item.type === 'film' && item.vimeo === undefined && item.src === undefined) {
        context.addIssue({
          code: 'custom',
          path: ['panels', index],
          message: 'A film needs a video file (`src`) or a Vimeo number (`vimeo`)',
        });
      }
    });
  });

/** The home gallery: src/data/home.json. */
/** A featured card of the gallery. Without a video (`src`) it shows its poster. */
const featuredCard = z.strictObject({
  project: z.string(),
  title: z.string(),
  src: mediaPath.optional(),
  poster: mediaPath,
  frame: rectangle,
  phoneFrame: rectangle,
  /** How far its corners are rounded, on either canvas in its own units: dealt with the cards. */
  radius: z.number().nonnegative(),
  hoverTitle: z.boolean().optional(),
  desktopOnly: z.boolean().optional(),
});

/** A row of the list under the cards. */
const archiveRow = z.strictObject({
  project: z.string(),
  title: z.string(),
  poster: mediaPath,
  src: mediaPath.optional(),
  crop: rectangle.optional(),
});

const homeFile = z.strictObject({
  /** Deal the featured cards into one another's places anew on every visit (scripts/lib/deal.ts). */
  deal: z.boolean().default(true),
  statement: z.string(),
  statementFrame: rectangle,
  statementPhoneFrame: rectangle,
  height: z.number().positive(),
  archiveTop: z.number(),
  rules: z.array(z.number()),
  featured: z.array(featuredCard).min(1, 'the gallery needs a card to open with'),
  archive: z.array(archiveRow),
  /**
   * The projects that are switched off: they have no page on the site and nothing leads to
   * them. Their files stay, and so does what they had in the gallery (`aside`).
   */
  off: z.array(z.string()).optional(),
  /**
   * Cards and rows that were taken out of the gallery and can come back: as they were, but
   * for a card's frames, which are the places that were given up for it (editor/lib/gallery.ts).
   */
  aside: z
    .strictObject({ featured: z.array(featuredCard), archive: z.array(archiveRow) })
    .optional(),
});

/** The gallery: src/data/home.json. */
export const home = homeFile.superRefine((value, context) => {
  const off = new Set(value.off);
  for (const list of ['featured', 'archive'] as const) {
    value[list].forEach((link, index) => {
      if (!off.has(link.project)) return;
      context.addIssue({
        code: 'custom',
        path: [list, index, 'project'],
        message: `“${link.project}” is switched off: the gallery cannot lead to it`,
      });
    });
  }
});

/** The site's signature and opening statement: src/data/identity.json. */
export const identity = z.strictObject({
  /** The logo at rest, in every page's navigation. */
  wordmark: mediaPath,
  /** The owner's animated logo, which the opening spread writes (src/lib/drawing.ts). */
  signature: mediaPath,
  /** The menu's link beside "Contact". */
  work: z.strictObject({
    label: z.string().trim().min(1),
    /** Taken out of the menu, on every page. */
    hidden: z.literal(true).optional(),
    /**
     * The page it leads to, by its slug: a case study's, or `side-works`, which is there
     * once it has a work (src/lib/works.ts). Without one: to the gallery.
     */
    page: z.string().optional(),
  }),
  intro: z.strictObject({ cover: mediaPath, statement: z.string() }),
});

/** src/data/contact.json. */
export const contact = z.strictObject({
  bio: z.array(z.string()).min(1),
  linkedin: z.url(),
  /** The QR code that adds Nando on WeChat. */
  wechat: mediaPath,
  /** His profile: the page shows it in a small frame of its own (Instagram's embed). */
  instagram: z.url(),
  chevron: mediaPath,
});

/**
 * The side works: pictures and videos, each with a few words (src/pages/side-works, in
 * the order given here). src/data/works.json.
 */
export const works = z.strictObject({
  title: z.string().trim().min(1),
  works: z.array(
    z.strictObject({
      /** A picture, or a video: its file says which. */
      src: mediaPath,
      /** A video's still, shown until it plays. It also says the video's proportions. */
      poster: mediaPath.optional(),
      /** Stands under it, and names it for whoever cannot see it. */
      title: z.string().trim().min(1),
      /** What is told of it once it is opened. */
      text: z.string().optional(),
      /** The video has a sound, which the visitor can turn on once it is opened. */
      sound: z.literal(true).optional(),
    }),
  ),
});

/**
 * Intrinsic sizes of the published images, plus an optional smaller rendition used
 * in `srcset`, and which of them are cut-outs: src/data/images.json.
 */
export const images = z.record(
  mediaPath,
  z
    .strictObject({
      width: z.number().int().positive(),
      height: z.number().int().positive(),
      small: mediaPath.optional(),
      smallWidth: z.number().int().positive().optional(),
      /**
       * The picture has see-through parts: an object cut out of its background. Such a
       * panel is not one of the cards that a canvas redraws (see lib/cards.ts).
       */
      cutout: z.literal(true).optional(),
    })
    .refine((image) => (image.small === undefined) === (image.smallWidth === undefined), {
      error: '`small` and `smallWidth` must be set together',
    }),
);

export type Rectangle = z.infer<typeof rectangle>;
export type Motion = z.infer<typeof motion>;

const strength = (name: EffectName) =>
  z.number().min(EFFECTS[name].min).max(EFFECTS[name].max).default(1);

/**
 * How strong the site's effects are: src/data/effects.json (see effects.ts). Each is a
 * share of what the effect was designed with; one left out is 1.
 */
export const effects = z.strictObject({
  drift: strength('drift'),
  flex: strength('flex'),
  pull: strength('pull'),
  bounce: strength('bounce'),
  tilt: strength('tilt'),
  sway: strength('sway'),
  swell: strength('swell'),
  marquee: strength('marquee'),
});

/** A colour the site can stand on: its text stays readable, its headings visible. */
const paper = z.string().superRefine((colour, context) => {
  const message = isColour(colour)
    ? refusal(colour)
    : 'A colour is written as # and six digits, in small letters: #e6ddcd';
  if (message) context.addIssue({ code: 'custom', message });
});

/** The site's background: src/data/colours.json (see colours.ts). */
export const colours = z.strictObject({
  paper,
  /** Phones have the same background unless this names one of their own. */
  phonePaper: paper.optional(),
});
