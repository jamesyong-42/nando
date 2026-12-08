/**
 * The files of the font atlases (scripts/font-atlas.ts). No three.js here: the page asks
 * for them while three.js is still on its way (src/webgl/loader.ts), not after it.
 */
import url312 from '../../../assets/fonts/msdf/space-grotesk-312.png?url';
import url400 from '../../../assets/fonts/msdf/space-grotesk-400.png?url';
import url450 from '../../../assets/fonts/msdf/space-grotesk-450.png?url';
import url700 from '../../../assets/fonts/msdf/space-grotesk-700.png?url';
import type { FontData } from './font';

/** The baked weights of Space Grotesk: each one's picture, and where its measures are. */
const FONTS: Readonly<Record<string, { url: string; data: () => Promise<FontData> }>> = {
  312: {
    url: url312,
    data: async () => (await import('../../../assets/fonts/msdf/space-grotesk-312.json')).default,
  },
  400: {
    url: url400,
    data: async () => (await import('../../../assets/fonts/msdf/space-grotesk-400.json')).default,
  },
  450: {
    url: url450,
    data: async () => (await import('../../../assets/fonts/msdf/space-grotesk-450.json')).default,
  },
  700: {
    url: url700,
    data: async () => (await import('../../../assets/fonts/msdf/space-grotesk-700.json')).default,
  },
};

export interface AtlasFiles {
  data: FontData;
  /** The picture as it was stored: who draws with it decodes it. */
  picture: Blob;
}

const asked = new Map<number, Promise<AtlasFiles>>();

/** Pictures still to be asked for: the lowest rank goes first, then the first asked. */
const waiting: { weight: number; rank: number; go: () => void }[] = [];
let busy = false;

/**
 * One picture at a time. Side by side they would share the line, and the lettering the
 * page opens with would come no sooner than lettering that only shows under the pointer.
 */
function next() {
  if (busy) return;
  const first = waiting.reduce<number>(
    (best, entry, i) => (entry.rank < (waiting[best]?.rank ?? Infinity) ? i : best),
    0,
  );
  const [entry] = waiting.splice(first, 1);
  if (!entry) return;
  busy = true;
  entry.go();
}

/** Whether a font weight has an atlas. */
export function hasAtlas(weight: number): boolean {
  return Object.hasOwn(FONTS, String(weight));
}

/**
 * A weight's atlas files. They are asked for once, whoever asks and however often.
 * `rank` says how soon the page needs them (0 first): the loader knows, a scene joins the
 * queue where its weight already stands. Rejects if that weight is not baked or does not
 * load; the next call tries again.
 */
export function atlasFiles(weight: number, rank = Infinity): Promise<AtlasFiles> {
  const font = FONTS[String(weight)];
  if (!font) return Promise.reject(new Error(`no font atlas for weight ${weight}`));
  const before = asked.get(weight);
  if (before) {
    const entry = waiting.find((other) => other.weight === weight);
    if (entry) entry.rank = Math.min(entry.rank, rank);
    return before;
  }
  const picture = new Promise<Blob>((resolve, reject) => {
    waiting.push({
      weight,
      rank,
      go() {
        fetch(font.url)
          .then((response) => {
            if (!response.ok) throw new Error(`font atlas: HTTP ${response.status}`);
            return response.blob();
          })
          .then(resolve, reject)
          .finally(() => {
            busy = false;
            next();
          });
      },
    });
  });
  // Not at once: every scene that starts in this turn has its say on the order first.
  setTimeout(next);
  const files = Promise.all([font.data(), picture]).then(([data, blob]) => ({
    data,
    picture: blob,
  }));
  asked.set(weight, files);
  files.catch(() => asked.delete(weight));
  return files;
}
