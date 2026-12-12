/**
 * Inner parallax for gallery cards: the media drifts vertically inside its frame as
 * the frame crosses the window, so it seems to lie well behind the page.
 *
 * The media is only a little larger than its frame, and drifts further than that lets
 * it cover. What it leaves bare is a part of the frame that is outside the window: a
 * frame coming in at the bottom has its media high, bare at its foot, which is still
 * below the window. (Learnt from rafaelcordeiro.cc, measured there: pictures 1.2 times
 * their frames, moving through them at 0.36 of the scroll's speed.)
 */
export interface Inner {
  speed: number;
  scale: number;
  spare: number;
}

export const INNER: Inner = {
  /** How fast the media moves through its frame, as a share of the scroll's speed. */
  speed: 0.4,
  /** How much larger than its frame the media is. */
  scale: 1.3,
  /**
   * The share of what the media overhangs its frame by that is kept unused at the
   * worst moment. The drift is written a frame or two after the scroll it answers:
   * this is what a fast scroll has to use up before a bare strip shows.
   */
  spare: 0.5,
};

/**
 * The drift at a share of the strength it was designed with: that much of its speed,
 * and the media that much of its extra size. The two go together, so that what covers
 * the frame at 1 covers it at any strength; at 0 the media is its frame's size and
 * stays put.
 */
export function innerAt(strength: number, inner: Inner = INNER): Inner {
  return {
    speed: inner.speed * strength,
    scale: 1 + (inner.scale - 1) * strength,
    spare: inner.spare,
  };
}

/**
 * How fast the media of a frame this tall may move through it. A frame shorter than
 * the window is all in view for a while, and the media has to cover all of it from the
 * moment its foot comes in until its top goes out: the shorter the frame, the slower.
 */
export function innerSpeed(height: number, viewportHeight: number, inner: Inner = INNER): number {
  const room = viewportHeight - height;
  if (room <= 0) return inner.speed;
  const over = (inner.scale - 1) * height;
  return Math.min(inner.speed, ((1 - inner.spare) * over) / room);
}

/**
 * How far the media lies from the middle of its frame, in frame heights: nothing when
 * the frame is in the middle of the window, high (negative) while it is below that,
 * low once it is above. It stops changing once the frame is outside the window.
 *
 * @param top The frame's top edge in the window, in px.
 * @param late How far the frame may have gone, up or down, by the time this is painted
 *   (see `lateBy`), in px. The media then covers that much more of the frame than the
 *   window shows: at any speed, what is bare is out of sight.
 */
export function innerShift(
  top: number,
  height: number,
  viewportHeight: number,
  late = 0,
  inner: Inner = INNER,
): number {
  if (height <= 0 || viewportHeight <= 0) return 0;
  const reach = (viewportHeight + height) / 2;
  const above = Math.max(-reach, Math.min(reach, viewportHeight / 2 - (top + height / 2)));
  const wanted = innerSpeed(height, viewportHeight, inner) * above;
  // The media overhangs its frame by `over` at each end. It may lie lower than that
  // only by as much of the frame as is above the window, and higher only by as much as
  // is below it.
  // A pixel of it is never used: an edge that lies exactly on the frame's shows through.
  const over = Math.max(0, ((inner.scale - 1) * height) / 2 - 1);
  const lowest = over + Math.max(0, -(top + late));
  const highest = -over - Math.max(0, top - late + height - viewportHeight);
  return Math.max(highest, Math.min(lowest, wanted)) / height;
}

/**
 * The page scrolls without waiting for scripts, so a drift is painted a frame or more
 * after the scroll position it was worked out for. This is how far the page may have
 * gone by then, in px: some frames' worth of the scroll's present speed, fading once
 * the scroll slows so that the media is not let go all at once.
 */
export const LATE = {
  /** How many times the distance scrolled since the last frame. */
  frames: 3,
  /** How long it takes to fade to 1/e, in ms. */
  fades: 120,
} as const;

/**
 * @param before What this returned for the last frame.
 * @param moved How far the page has scrolled since then, in px.
 * @param elapsed How long ago that was, in ms.
 */
export function lateBy(before: number, moved: number, elapsed: number): number {
  const faded = elapsed > 0 ? before * Math.exp(-elapsed / LATE.fades) : before;
  return Math.max(Math.abs(moved) * LATE.frames, faded);
}

/**
 * The custom properties read by the card media (gallery.css): whole values for
 * `translate` and `scale`, because those must stay `none` while the effect is off.
 *
 * @param shift From `innerShift`.
 */
export function innerStyle(shift: number, scale: number = INNER.scale) {
  return {
    '--inner-shift': `0 ${(shift * 100).toFixed(3)}%`,
    '--inner-scale': scale.toFixed(3),
  };
}

/** The properties `innerStyle` sets, for clearing them again. */
export const INNER_PROPERTIES = ['--inner-shift', '--inner-scale'] as const;

/**
 * Reads the parallax back from a card: how far the media is shifted, in frame heights,
 * and its scale. Without the effect that is no shift at scale 1.
 */
export function readInner(card: HTMLElement): { shift: number; scale: number } {
  const percent = Number.parseFloat(
    card.style.getPropertyValue('--inner-shift').split(' ')[1] ?? '',
  );
  const scale = Number.parseFloat(card.style.getPropertyValue('--inner-scale'));
  return {
    shift: Number.isFinite(percent) ? percent / 100 : 0,
    scale: Number.isFinite(scale) ? scale : 1,
  };
}
