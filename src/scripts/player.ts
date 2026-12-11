import {
  along,
  AWAKE,
  clock,
  FADE,
  keyAction,
  loadedTo,
  pressed,
  spoken,
  type Asked,
  type Press,
} from './lib/player';

/** What a phone's browser has instead of a full screen for any element. */
interface OwnFullScreen {
  webkitEnterFullscreen?: () => void;
}

/** Turns off the sound of the player that has it: only one is heard at a time. */
let hush: (() => void) | undefined;

/**
 * The player of one video with sound (src/components/PlayerControls.astro). The video
 * plays by itself silently (src/scripts/media.ts starts, pauses and loads it, and says
 * on the holder what it is doing); this gives it its sound and its controls.
 */
function setupPlayer(
  holder: HTMLElement,
  video: HTMLVideoElement,
  ui: HTMLElement,
  pulse: (holder: Element, did: 'play' | 'pause' | 'sound') => void,
) {
  const soundButton = ui.querySelector<HTMLButtonElement>('[data-player-sound]');
  const said = ui.querySelector<HTMLElement>('[data-player-said]');
  const playButton = ui.querySelector<HTMLButtonElement>('[data-player-play]');
  const fullButton = ui.querySelector<HTMLButtonElement>('[data-player-full]');
  const now = ui.querySelector<HTMLElement>('[data-player-now]');
  const length = ui.querySelector<HTMLElement>('[data-player-length]');
  const line = ui.querySelector<HTMLInputElement>('[data-player-line]');
  if (!soundButton || !said || !playButton || !fullButton || !now || !length || !line) return;
  const label = video.getAttribute('aria-label') ?? '';
  const own = video as HTMLVideoElement & OwnFullScreen;
  let sound = false;
  let fading = 0;
  let sleep = 0;
  let scrubbing = false;

  const state = () => ({
    started: holder.hasAttribute('data-started'),
    playing: !video.paused,
    sound,
  });

  /** Brings the sound's level to `to` over a moment, then does `then`. */
  function fade(to: number, then?: () => void) {
    cancelAnimationFrame(fading);
    const from = video.volume;
    const began = performance.now();
    const step = (time: number) => {
      const part = Math.max(0, Math.min(1, (time - began) / FADE));
      video.volume = from + (to - from) * part;
      if (part < 1) fading = requestAnimationFrame(step);
      else then?.();
    };
    fading = requestAnimationFrame(step);
  }
  const off = () => setSound(false);
  function setSound(on: boolean) {
    if (on === sound) return;
    sound = on;
    if (on) {
      if (hush !== off) hush?.();
      hush = off;
      video.volume = 0;
      video.muted = false;
      fade(1);
    } else {
      if (hush === off) hush = undefined;
      fade(0, () => {
        video.muted = true;
        video.volume = 1;
      });
    }
    show();
  }
  function apply(asked: Asked) {
    if (asked.sound !== undefined) setSound(asked.sound);
    if (asked.play === true && video.paused) void video.play().catch(() => undefined);
    if (asked.play === false && !video.paused) video.pause();
  }
  const press = (what: Press) => apply(pressed(state(), what));

  function show() {
    holder.toggleAttribute('data-sound', sound);
    soundButton?.setAttribute('aria-pressed', String(sound));
    const word = sound ? 'On' : 'Off';
    if (said && said.textContent !== word) said.textContent = word;
    playButton?.setAttribute('aria-label', `${video.paused ? 'Play' : 'Pause'} ${label}`.trim());
  }
  /** Says how far the video has played and loaded: on the line and in the time. */
  function tell() {
    if (!line || !now || !length) return;
    const total = video.duration;
    const time = video.currentTime;
    const part = along(time, total);
    const ranges: [number, number][] = [];
    for (let index = 0; index < video.buffered.length; index++) {
      ranges.push([video.buffered.start(index), video.buffered.end(index)]);
    }
    ui.style.setProperty('--played', part.toFixed(4));
    ui.style.setProperty('--loaded', loadedTo(ranges, time, total).toFixed(4));
    const [at, of] = [clock(time), clock(total)];
    if (now.textContent !== at) {
      now.textContent = at;
      line.setAttribute('aria-valuetext', `${spoken(time)} of ${spoken(total)}`);
    }
    if (length.textContent !== of) length.textContent = of;
    if (!scrubbing) line.value = String(part * 1000);
  }
  function seek(time: number) {
    if (!Number.isFinite(video.duration)) return;
    video.currentTime = Math.max(0, Math.min(video.duration, time));
    tell();
  }

  /** The controls come with the pointer, and go when it has rested on the picture. */
  function wake() {
    holder.setAttribute('data-awake', '');
    clearTimeout(sleep);
    sleep = window.setTimeout(() => {
      // Not from under the pointer, nor from under a finger on the line.
      if (scrubbing || ui.querySelector('.player-row > :hover, .player-line:hover')) wake();
      else holder.removeAttribute('data-awake');
    }, AWAKE);
  }
  function doze() {
    if (scrubbing) return;
    clearTimeout(sleep);
    holder.removeAttribute('data-awake');
  }

  function full() {
    if (document.fullscreenElement === holder) {
      void document.exitFullscreen();
    } else if (document.fullscreenEnabled) {
      void holder.requestFullscreen().catch(() => own.webkitEnterFullscreen?.());
    } else {
      own.webkitEnterFullscreen?.();
    }
  }
  if (!document.fullscreenEnabled && !own.webkitEnterFullscreen) fullButton.hidden = true;
  document.addEventListener('fullscreenchange', () => {
    const is = document.fullscreenElement === holder;
    fullButton.setAttribute('aria-label', `${is ? 'Leave full screen' : 'Full screen'}: ${label}`);
    if (is) wake();
  });

  holder.addEventListener('click', (event) => {
    if (event.target instanceof Element && event.target.closest('button, input, a')) return;
    const asked = pressed(state(), 'picture');
    apply(asked);
    pulse(holder, asked.sound ? 'sound' : asked.play ? 'play' : 'pause');
    wake();
  });
  soundButton.addEventListener('click', () => press('sound'));
  playButton.addEventListener('click', () => press('play'));
  fullButton.addEventListener('click', full);
  // A mouse brings the controls by moving; a finger that scrolls the page past does not.
  const moved = (event: PointerEvent) => {
    if (event.pointerType === 'mouse') wake();
  };
  holder.addEventListener('pointermove', moved, { passive: true });
  holder.addEventListener('pointerdown', moved, { passive: true });
  ui.addEventListener('click', wake);
  holder.addEventListener('pointerleave', (event) => {
    if (event.pointerType === 'mouse') doze();
  });
  holder.addEventListener('keydown', (event) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const action = keyAction(event.key);
    if (!action) return;
    // The line's own steps are of its thousandths: the arrows move by seconds here.
    event.preventDefault();
    wake();
    if (action.kind === 'toggle') press('play');
    else if (action.kind === 'sound') press('sound');
    else if (action.kind === 'full') full();
    else if (action.kind === 'seek') seek(video.currentTime + action.by);
    else seek(action.part * video.duration);
  });

  line.addEventListener('pointerdown', () => {
    scrubbing = true;
    holder.setAttribute('data-scrub', '');
  });
  for (const type of ['pointerup', 'pointercancel', 'change']) {
    line.addEventListener(type, () => {
      scrubbing = false;
      holder.removeAttribute('data-scrub');
    });
  }
  line.addEventListener('input', () => seek((Number(line.value) / 1000) * video.duration));

  for (const type of ['play', 'pause', 'ended']) video.addEventListener(type, show);
  video.addEventListener('volumechange', () => {
    // Its sound was taken from outside: it left the window, or could not be played.
    if (video.muted && sound) {
      cancelAnimationFrame(fading);
      video.volume = 1;
      sound = false;
      if (hush === off) hush = undefined;
      show();
    }
  });
  for (const type of ['timeupdate', 'durationchange', 'progress', 'seeking', 'seeked']) {
    video.addEventListener(type, tell);
  }

  // The first time it plays, silently, the dots say what they are for a moment.
  video.addEventListener(
    'playing',
    () => {
      if (sound) return;
      holder.setAttribute('data-invites', '');
      window.setTimeout(() => holder.removeAttribute('data-invites'), AWAKE);
    },
    { once: true },
  );

  ui.hidden = false;
  show();
  tell();
}

/** Gives every video with sound on the page (`data-player`) its player. */
export function setupPlayers(pulse: (holder: Element, did: 'play' | 'pause' | 'sound') => void) {
  for (const holder of document.querySelectorAll<HTMLElement>('[data-player]')) {
    const video = holder.querySelector('video');
    const ui = holder.querySelector<HTMLElement>('[data-player-ui]');
    if (video && ui) setupPlayer(holder, video, ui, pulse);
  }
}
