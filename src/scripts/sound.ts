import { PLUCK_EVENT, pluckNote, pluckOf } from './lib/pluck';

/** A major pentatonic scale from C3 to C5, in Hz. */
const SCALE = [130.81, 146.83, 164.81, 196, 220, 261.63, 293.66, 329.63, 392, 440, 523.25] as const;
const ROOT = SCALE[0];
const ARPEGGIO = [0, 2, 4, 7] as const;

/** How long a plucked string rings, in seconds. */
const PLUCK_RINGS = 1.6;

/** Turns the sound on or off. It is heard as soon as the browser lets it be. */
type Instrument = (on: boolean) => void;

/** Where the choice is kept for the pages that follow in this tab. */
const KEPT = 'sound';
/** How long the button at the top of the page shows its words after a change, in ms. */
const SAID = 1800;

/**
 * Generative sound. The visitor's first click creates the audio graph. Pointer
 * position selects a pentatonic note and the filter cutoff; faster movements sweep
 * through an arpeggio. Sound fades out when the pointer idles, the page is hidden or
 * a film is playing with audio. `heard` is told whenever it starts or stops being
 * audible.
 */
function createInstrument(heard: (playing: boolean) => void): Instrument {
  const audio = new AudioContext();
  const root = audio.createOscillator();
  const fifth = audio.createOscillator();
  const filter = audio.createBiquadFilter();
  const vibrato = audio.createOscillator();
  const depth = audio.createGain();
  const delay = audio.createDelay();
  const feedback = audio.createGain();
  const sweep = audio.createOscillator();
  const sweepDepth = audio.createGain();
  const pan = audio.createStereoPanner();
  const gain = audio.createGain();
  root.type = 'sine';
  fifth.type = 'triangle';
  fifth.detune.value = 8;
  root.frequency.value = ROOT;
  fifth.frequency.value = ROOT * 1.498;
  filter.type = 'lowpass';
  filter.frequency.value = 400;
  filter.Q.value = 4.5;
  vibrato.frequency.value = 2.5;
  depth.gain.value = 30;
  gain.gain.value = 0.0001;
  delay.delayTime.value = 0.005;
  feedback.gain.value = 0.45;
  sweep.frequency.value = 0.35;
  sweepDepth.gain.value = 0.003;
  root.connect(filter);
  fifth.connect(filter);
  vibrato.connect(depth).connect(filter.frequency);
  filter.connect(pan);
  filter.connect(delay).connect(pan);
  delay.connect(feedback).connect(delay);
  sweep.connect(sweepDepth).connect(delay.delayTime);
  pan.connect(gain).connect(audio.destination);
  for (const oscillator of [root, fifth, vibrato, sweep]) oscillator.start();

  // A plucked string of the opening spread sounds its own note, over the drone.
  document.addEventListener(PLUCK_EVENT, (event) => {
    const pluck = pluckOf(event);
    if (!pluck || !enabled || document.hidden || audio.state !== 'running') return;
    const now = audio.currentTime;
    const note = SCALE[pluckNote(pluck.string, pluck.strings, SCALE.length)] ?? ROOT;
    const string = audio.createOscillator();
    const tone = audio.createBiquadFilter();
    const level = audio.createGain();
    const place = audio.createStereoPanner();
    string.type = 'triangle';
    string.frequency.value = note * 2;
    // A pluck is bright at first and dulls as it rings.
    tone.type = 'lowpass';
    tone.frequency.setValueAtTime(note * 12, now);
    tone.frequency.exponentialRampToValueAtTime(note * 2.5, now + 0.5);
    level.gain.setValueAtTime(0.0001, now);
    level.gain.exponentialRampToValueAtTime(0.03 + 0.11 * pluck.strength, now + 0.006);
    level.gain.exponentialRampToValueAtTime(0.0001, now + PLUCK_RINGS);
    place.pan.value = Math.max(-0.8, Math.min(0.8, pluck.along * 1.6 - 0.8));
    string.connect(tone).connect(level).connect(place).connect(audio.destination);
    string.start(now);
    string.stop(now + PLUCK_RINGS);
    string.addEventListener('ended', () => place.disconnect());
  });

  let enabled = false;
  let idle = false;
  let noteX = 0.5;
  let step = 0;
  let arp = 0;
  let timeout = 0;
  let last: { x: number; y: number; time: number } | undefined;

  function stopArpeggio() {
    clearInterval(arp);
    arp = 0;
  }
  function volume() {
    const now = audio.currentTime;
    const audibleFilm = [...document.querySelectorAll('video')].some(
      (video) => !video.paused && !video.muted && video.volume > 0,
    );
    const play = enabled && !idle && !document.hidden && !audibleFilm;
    heard(play && audio.state === 'running');
    gain.gain.cancelScheduledValues(now);
    gain.gain.setTargetAtTime(play ? 0.14 : 0.0001, now, play ? 0.62 : 0.15);
    if (!play) stopArpeggio();
  }
  function selectNote(index: number) {
    const frequency = SCALE[Math.min(SCALE.length - 1, Math.max(0, index))] ?? ROOT;
    root.frequency.setTargetAtTime(frequency, audio.currentTime, 0.06);
    fifth.frequency.setTargetAtTime(frequency * 1.498, audio.currentTime, 0.08);
  }
  function resetIdle() {
    if (idle) {
      idle = false;
      volume();
    }
    clearTimeout(timeout);
    timeout = window.setTimeout(() => {
      idle = true;
      volume();
    }, 2200);
  }

  window.addEventListener(
    'pointermove',
    (event) => {
      if (!enabled || document.hidden) return;
      const now = performance.now();
      const speed = last
        ? Math.hypot(event.clientX - last.x, event.clientY - last.y) / Math.max(1, now - last.time)
        : 0;
      last = { x: event.clientX, y: event.clientY, time: now };
      resetIdle();
      noteX = Math.max(0, Math.min(1, event.clientX / innerWidth));
      const y = 1 - event.clientY / innerHeight;
      if (speed > 0.6 && !arp) {
        arp = window.setInterval(() => {
          const interval = ARPEGGIO[step++ % ARPEGGIO.length] ?? 0;
          selectNote(Math.floor(noteX * (SCALE.length - 4)) + interval);
        }, 140);
      } else if (speed < 0.2) stopArpeggio();
      if (!arp) selectNote(Math.floor(noteX * SCALE.length));
      const fast = speed > 2.8;
      pan.pan.setTargetAtTime(noteX * 1.6 - 0.8, audio.currentTime, 0.08);
      filter.frequency.setTargetAtTime(150 + y * y * 2250, audio.currentTime, 0.1);
      filter.Q.setTargetAtTime(fast ? 18 : 4.5, audio.currentTime, 0.2);
      sweep.frequency.setTargetAtTime(arp ? 1.5 : 0.35, audio.currentTime, 0.2);
      feedback.gain.setTargetAtTime(fast ? 0.75 : 0.45, audio.currentTime, 0.2);
      vibrato.frequency.setTargetAtTime(fast ? 15 : 0.5 + 6 * y, audio.currentTime, 0.2);
    },
    { passive: true },
  );
  document.addEventListener('visibilitychange', volume);
  for (const type of ['play', 'pause', 'volumechange'])
    document.addEventListener(type, volume, true);
  window.addEventListener('pagehide', () => {
    stopArpeggio();
    void audio.suspend();
  });
  // A browser starts no sound before the visitor has done something on the page (or,
  // in some, on the page before it). Asked again at every press, until it does.
  const start = () => {
    if (enabled && audio.state === 'suspended') void audio.resume().catch(() => undefined);
  };
  audio.addEventListener('statechange', volume);
  window.addEventListener('pageshow', start);
  window.addEventListener('pointerdown', start, { capture: true, passive: true });
  window.addEventListener('keydown', start, { capture: true });

  return (on) => {
    enabled = on;
    idle = false;
    last = undefined;
    clearTimeout(timeout);
    start();
    volume();
    if (enabled) resetIdle();
  };
}

/** The choice made on an earlier page of this visit, if the browser keeps such things. */
function kept(): boolean {
  try {
    return sessionStorage.getItem(KEPT) === 'on';
  } catch {
    return false;
  }
}
function keep(on: boolean) {
  try {
    if (on) sessionStorage.setItem(KEPT, 'on');
    else sessionStorage.removeItem(KEPT);
  } catch {
    // Nowhere to keep it: the next page starts silent.
  }
}

/**
 * Wires every `[data-sound]` button to one shared instrument, created on first use. The
 * choice holds for the visit: a page opened with the sound on goes on sounding (the
 * script in Site.astro's head says so on the document before the first paint, for the
 * buttons to show it from the start).
 */
export function setupSound() {
  const buttons = [...document.querySelectorAll<HTMLButtonElement>('[data-sound]')];
  const root = document.documentElement;
  if (typeof AudioContext === 'undefined') {
    delete root.dataset.audio;
    return;
  }
  let instrument: Instrument | undefined;
  let active = false;
  let playing = false;
  let said = 0;

  const show = () => {
    if (active) root.dataset.audio = playing ? 'playing' : 'on';
    else delete root.dataset.audio;
    for (const button of buttons) {
      button.setAttribute('aria-pressed', String(active));
      const state = button.querySelector<HTMLElement>('[data-sound-state]');
      if (state) state.textContent = active ? 'On' : 'Off';
    }
  };
  const set = (on: boolean) => {
    active = on;
    keep(on);
    instrument ??= createInstrument((now) => {
      if (playing === now) return;
      playing = now;
      show();
    });
    instrument(on);
    show();
  };
  /** The buttons say what has changed: the new word comes up, and stays for a moment. */
  const say = () => {
    clearTimeout(said);
    for (const button of buttons) {
      const state = button.querySelector<HTMLElement>('[data-sound-state]');
      if (state) {
        delete state.dataset.changed;
        // Laid out without it, for the animation to start over.
        state.getBoundingClientRect();
        state.dataset.changed = '';
      }
      button.dataset.said = '';
    }
    said = window.setTimeout(() => {
      for (const button of buttons) delete button.dataset.said;
    }, SAID);
  };

  for (const button of buttons) {
    button.hidden = false;
    button.addEventListener('click', () => {
      set(!active);
      say();
    });
  }
  if (kept()) set(true);
}
