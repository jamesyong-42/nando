/**
 * The site's background: src/data/colours.json, chosen in the editor's sidebar (README,
 * "The editor"). One colour for the desktop's layout and one for phones, which is the
 * desktop's where the file names none.
 *
 * A page says a background that is not the original on its root, in custom properties
 * that src/styles/base.css and scroll-cue.css read: with the original colours it says
 * nothing. No script of the site imports this file.
 */

/** The backgrounds the site was designed with, as src/styles/base.css has them. */
export const PAPER = { desktop: '#e6ddcd', phone: '#dedede' } as const;
/** What is written on them, from the same place: the text's blue, the headings' yellow. */
export const INK = '#001eff';
export const ACID = '#eaff00';

/** How far the text has to stand out from the background: WCAG 2.2 AA, for small text. */
export const READABLE = 4.5;
/**
 * How far the background has to be from the headings' yellow, which no contrast sum asks
 * of it: a distance in Oklab. The original's is 0.2, that of a pale yellow 0.12.
 */
const APART = 0.1;

export interface Colours {
  paper: string;
  /** Only where phones have a colour of their own. */
  phonePaper?: string | undefined;
}

type Triple = readonly [number, number, number];

/** A colour as this file, the data and the browser's colour field write it. */
export const isColour = (text: string) => /^#[0-9a-f]{6}$/.test(text);

/** Red, green and blue, 0…255. */
function channels(colour: string): Triple {
  const value = Number.parseInt(colour.slice(1), 16);
  return [value >> 16, (value >> 8) & 255, value & 255];
}

const hex = (rgb: Triple) =>
  `#${rgb.map((channel) => Math.round(channel).toString(16).padStart(2, '0')).join('')}`;

/** The channels as amounts of light, 0…1. */
function light(colour: string): Triple {
  const linear = (channel: number) => {
    const share = channel / 255;
    return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
  };
  const [r, g, b] = channels(colour);
  return [linear(r), linear(g), linear(b)];
}

function luminance(colour: string): number {
  const [r, g, b] = light(colour);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** How far two colours stand out from each other, 1…21, as WCAG counts it. */
export function contrast(one: string, other: string): number {
  const a = luminance(one);
  const b = luminance(other);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

/** A colour in Oklab, where equal distances look about equally different. */
function oklab(colour: string): Triple {
  const [r, g, b] = light(colour);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

function distance(one: string, other: string): number {
  const [l, a, b] = oklab(one);
  const [m, c, d] = oklab(other);
  return Math.hypot(l - m, a - c, b - d);
}

/** A contrast in words' figures: rounded down, so that one that falls short never reads 4.5. */
export const ratio = (value: number) => (Math.floor(value * 10) / 10).toFixed(1);

/** Why the site cannot stand on this background, for the person choosing it, if it cannot. */
export function refusal(paper: string): string | undefined {
  const text = contrast(paper, INK);
  if (text < READABLE) {
    return `${paper} is too dark for the blue text to be read on it: the contrast is ${ratio(text)} to 1, and it takes ${READABLE}.`;
  }
  if (distance(paper, ACID) < APART) {
    return `${paper} is too close to the yellow of the headings: they would disappear on it.`;
  }
  return undefined;
}

/** The colour itself if the site can stand on it, or the first that will do on its way to white. */
export function nearest(paper: string): string {
  const from = channels(paper);
  const steps = 100;
  for (let step = 0; step < steps; step++) {
    const part = step / steps;
    const [r, g, b] = from.map((channel) => channel + (255 - channel) * part);
    const lighter = hex([r ?? 255, g ?? 255, b ?? 255]);
    if (!refusal(lighter)) return lighter;
  }
  return '#ffffff';
}

/**
 * The scroll cue's colour on a background. It is drawn with `mix-blend-mode: difference`,
 * so this is what comes out there as the ink, or as near to it as a channel can get.
 */
export function cueOn(paper: string): string {
  const ink = channels(INK);
  const cue = channels(paper).map((ground, index) => {
    const wanted = ink[index] ?? 0;
    const seen = (value: number) => Math.abs(Math.abs(ground - value) - wanted);
    // What gives the ink exactly, where there is such a value, and the two ends.
    return [ground - wanted, ground + wanted, 0, 255]
      .filter((value) => value >= 0 && value <= 255)
      .reduce((best, value) => (seen(value) < seen(best) ? value : best));
  });
  return hex([cue[0] ?? 0, cue[1] ?? 0, cue[2] ?? 0]);
}

/** The background of each layout. */
export function papers(colours: Colours): { desktop: string; phone: string } {
  return { desktop: colours.paper, phone: colours.phonePaper ?? colours.paper };
}

/**
 * What a page's root says of the background. A property without a value is one to leave
 * out, or to take away: that layout has its original colour.
 */
export function paperProperties(colours: Colours): Record<string, string | undefined> {
  const { desktop, phone } = papers(colours);
  const own = desktop !== PAPER.desktop;
  const ownOnPhones = phone !== PAPER.phone;
  return {
    '--paper-desktop': own ? desktop : undefined,
    '--cue-desktop': own ? cueOn(desktop) : undefined,
    '--paper-phone': ownOnPhones ? phone : undefined,
    '--cue-phone': ownOnPhones ? cueOn(phone) : undefined,
  };
}
