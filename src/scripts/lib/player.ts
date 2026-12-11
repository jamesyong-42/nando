/**
 * The sums of a video's player (src/scripts/player.ts): what a press does, how a time
 * is written, which key does what. Nothing here touches the page.
 */

/** What a player's video is doing. */
export interface PlayerState {
  /** Whether it has ever played: until then its poster shows, with a button to start it. */
  started: boolean;
  playing: boolean;
  /** Whether its sound is on. A video starts by itself only without it. */
  sound: boolean;
}

/** What was pressed: the picture itself, or one of the two buttons under it. */
export type Press = 'picture' | 'play' | 'sound';

/** What a press asks for: anything left out stays as it is. */
export interface Asked {
  play?: boolean;
  sound?: boolean;
}

/**
 * What a press does.
 * - A video that plays by itself does so silently, so the first press on its picture
 *   is for its sound. From then on the picture pauses and plays.
 * - A video that has not started (motion or data are to be spared) starts with its
 *   sound: the visitor asked for it.
 * - The buttons do what they say, whatever the sound.
 */
export function pressed(state: PlayerState, press: Press): Asked {
  if (press === 'sound') return state.sound ? { sound: false } : { sound: true, play: true };
  if (!state.started) return { play: true, sound: true };
  if (press === 'picture' && !state.sound) return { play: true, sound: true };
  return { play: !state.playing };
}

/** A time as a player writes it: 0:07, 2:13, 1:02:03. */
export function clock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const whole = Math.floor(seconds);
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor((whole % 3600) / 60);
  const rest = String(whole % 60).padStart(2, '0');
  return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${rest}` : `${minutes}:${rest}`;
}

/** A time as it is read out: "2 minutes 13 seconds". */
export function spoken(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0 seconds';
  const whole = Math.floor(seconds);
  const minutes = Math.floor(whole / 60);
  const rest = whole % 60;
  const said = (count: number, unit: string) => `${count} ${unit}${count === 1 ? '' : 's'}`;
  if (!minutes) return said(rest, 'second');
  return rest ? `${said(minutes, 'minute')} ${said(rest, 'second')}` : said(minutes, 'minute');
}

/** How far through a video a time is, 0…1; nothing of a video whose length is not known. */
export function along(time: number, length: number): number {
  if (!Number.isFinite(length) || length <= 0 || !Number.isFinite(time)) return 0;
  return Math.max(0, Math.min(1, time / length));
}

/** How far a video is loaded from where it plays, 0…1 of its length. */
export function loadedTo(
  ranges: readonly (readonly [start: number, end: number])[],
  time: number,
  length: number,
): number {
  let end = time;
  for (const [from, to] of ranges) {
    // Ranges that touch are one: a browser reports a gap of a frame between them.
    if (from <= end + 0.5 && to > end) end = to;
  }
  return along(end, length);
}

/** How far an arrow key moves a video, in seconds. */
export const KEY_STEP = 5;

/** What a key does while the keyboard is in a player. */
export type KeyAction =
  | { kind: 'toggle' }
  | { kind: 'sound' }
  | { kind: 'full' }
  | { kind: 'seek'; by: number }
  | { kind: 'to'; part: number };

/**
 * The keys of a player, as the players of the large film sites have them: K pauses and
 * plays, M is the sound, F the full screen, the arrows go back and on, Home and End to
 * the ends. Space is left to the button it is pressed on.
 */
export function keyAction(key: string): KeyAction | undefined {
  switch (key.length === 1 ? key.toLowerCase() : key) {
    case 'k':
      return { kind: 'toggle' };
    case 'm':
      return { kind: 'sound' };
    case 'f':
      return { kind: 'full' };
    case 'ArrowLeft':
      return { kind: 'seek', by: -KEY_STEP };
    case 'ArrowRight':
      return { kind: 'seek', by: KEY_STEP };
    case 'Home':
      return { kind: 'to', part: 0 };
    case 'End':
      return { kind: 'to', part: 1 };
    default:
      return undefined;
  }
}

/** How long the controls stay after the pointer's last movement, in ms. */
export const AWAKE = 2600;
/** How long a video's sound takes to come up or go, in ms. */
export const FADE = 280;
