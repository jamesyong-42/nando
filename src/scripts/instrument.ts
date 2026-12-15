import { PLUCK_EVENT, pluckNote, pluckOf } from './lib/pluck';
import {
  arpeggioNote,
  cutoffAt,
  distortionCurve,
  noteAt,
  panAt,
  SCALE,
  SOUND,
  wobbleAt,
} from './lib/sound';

const ROOT = SCALE[0];

/** How long a plucked string rings, in seconds. */
const PLUCK_RINGS = 1.6;

/** Turns the sound on or off. It is heard as soon as the browser lets it be. */
export type Instrument = (on: boolean) => void;

/**
 * How loud the sound was as a page was left, and when. The original never leaves its
 * page, so its sound goes on through a page change; here the next page's instrument
 * takes it up where this one left it, if it opens within this many milliseconds.
 */
const LEVEL = 'sound-level';
const TAKEN_UP_WITHIN = 4000;
/** The level the page before left the sound at, if it has only just been left. */
function leftAt(): number | undefined {
  try {
    const [level, time] = (sessionStorage.getItem(LEVEL) ?? '').split('|').map(Number);
    sessionStorage.removeItem(LEVEL);
    if (level === undefined || time === undefined) return undefined;
    const fresh = Date.now() - time < TAKEN_UP_WITHIN;
    return fresh && level > SOUND.silent && level <= SOUND.level ? level : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Generative sound, as the original site makes it (its numbers are in lib/sound.ts):
 * two voices a fifth apart through a filter that something sweeps, a stage that drives
 * them hard in chaos, a flanger, and a place between the ears.
 *
 * - The pointer's place picks a note of a pentatonic scale (across) and how open the
 *   filter is (down). A fast pointer plays an arpeggio from that note instead; a very
 *   fast one brings chaos: distortion, a ringing filter, notes off their pitch.
 * - It comes and goes slowly, over five seconds, and goes when the pointer has rested
 *   for two, when the page is hidden or while a film is heard.
 *
 * `heard` is told whenever it starts or stops being audible.
 */
export function createInstrument(heard: (playing: boolean) => void): Instrument {
  const audio = new AudioContext();
  const root = audio.createOscillator();
  const fifth = audio.createOscillator();
  const filter = audio.createBiquadFilter();
  const wobble = audio.createOscillator();
  const depth = audio.createGain();
  const drive = audio.createWaveShaper();
  const flanger = audio.createGain();
  const delay = audio.createDelay(1);
  const feedback = audio.createGain();
  const sweep = audio.createOscillator();
  const sweepDepth = audio.createGain();
  const pan = audio.createStereoPanner();
  const gain = audio.createGain();
  root.type = 'sine';
  fifth.type = 'triangle';
  fifth.detune.value = SOUND.detune;
  root.frequency.value = ROOT;
  fifth.frequency.value = ROOT * 1.5;
  filter.type = 'lowpass';
  filter.frequency.value = 400;
  filter.Q.value = SOUND.resonance;
  wobble.frequency.value = 2.5;
  depth.gain.value = SOUND.wobble;
  gain.gain.value = leftAt() ?? SOUND.starts;
  delay.delayTime.value = SOUND.delay;
  feedback.gain.value = SOUND.feedback;
  sweep.frequency.value = SOUND.sweepCalm;
  sweepDepth.gain.value = SOUND.sweep;
  // Voices → filter → drive → flanger (as it is, and delayed, the delay fed back) → pan → level.
  root.connect(filter);
  fifth.connect(filter);
  wobble.connect(depth).connect(filter.frequency);
  filter.connect(drive).connect(flanger);
  flanger.connect(pan);
  flanger.connect(delay).connect(pan);
  delay.connect(feedback).connect(delay);
  sweep.connect(sweepDepth).connect(delay.delayTime);
  pan.connect(gain).connect(audio.destination);
  for (const oscillator of [root, fifth, wobble, sweep]) oscillator.start();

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
  let chaotic = false;
  let noteX = 0.5;
  let step = 0;
  let arp = 0;
  let timeout = 0;
  /**
   * The pointer at the last move that was played, and its speed then, in pixels a
   * millisecond. Before the first, it is as the original has it: at the window's corner
   * when the page opened, so that the first move is a slow one.
   */
  let last = { x: 0, y: 0, time: performance.timeOrigin };
  let speed = 0;
  let curve: Float32Array<ArrayBuffer> | undefined;

  function stopArpeggio() {
    clearInterval(arp);
    arp = 0;
  }
  const filmHeard = () =>
    [...document.querySelectorAll('video')].some(
      (video) =>
        !video.paused && !video.ended && video.readyState > 2 && video.volume > 0 && !video.muted,
    );
  /** Brings the sound up or takes it away, slowly, from wherever its level is. */
  function volume() {
    const now = audio.currentTime;
    const play = enabled && !idle && !document.hidden && !filmHeard();
    heard(play && audio.state === 'running');
    gain.gain.cancelScheduledValues(now);
    gain.gain.setValueAtTime(Math.max(SOUND.silent, gain.gain.value), now);
    gain.gain.exponentialRampToValueAtTime(play ? SOUND.level : SOUND.silent, now + SOUND.fades);
  }
  function startArpeggio() {
    if (arp) return;
    arp = window.setInterval(() => {
      if (!enabled || idle || document.hidden) return;
      const now = audio.currentTime;
      step = (step + 1) % 4;
      // In chaos the notes are off their pitch, each by its own amount.
      const off = chaotic ? (Math.random() * 2 - 1) * SOUND.jitter : 0;
      const note = arpeggioNote(noteX, step);
      root.frequency.setTargetAtTime(note + off, now, 0.04);
      fifth.frequency.setTargetAtTime(note * SOUND.fifth + off, now, 0.06);
    }, SOUND.arpeggioEvery);
  }
  function resetIdle() {
    if (idle) {
      idle = false;
      volume();
    }
    clearTimeout(timeout);
    timeout = window.setTimeout(() => {
      idle = true;
      stopArpeggio();
      volume();
    }, SOUND.rests);
  }

  window.addEventListener(
    'mousemove',
    (event) => {
      if (!enabled) return;
      resetIdle();
      if (document.hidden || filmHeard()) return;
      const time = Date.now();
      const passed = time - last.time;
      if (passed > 0) speed = Math.hypot(event.clientX - last.x, event.clientY - last.y) / passed;
      last = { x: event.clientX, y: event.clientY, time };
      noteX = event.clientX / innerWidth;
      const now = audio.currentTime;

      if (speed > SOUND.arpeggioAbove) {
        startArpeggio();
        sweep.frequency.setTargetAtTime(SOUND.sweepFast, now, 0.2);
      } else if (speed < SOUND.arpeggioBelow && arp) {
        stopArpeggio();
        sweep.frequency.setTargetAtTime(SOUND.sweepCalm, now, 0.5);
      }

      if (speed > SOUND.chaosAbove) {
        if (!chaotic) {
          chaotic = true;
          drive.curve = curve ??= distortionCurve();
          filter.Q.setTargetAtTime(SOUND.chaosResonance, now, 0.1);
          wobble.frequency.setTargetAtTime(SOUND.chaosWobble, now, 0.1);
          feedback.gain.setTargetAtTime(SOUND.chaosFeedback, now, 0.1);
        }
      } else if (chaotic) {
        chaotic = false;
        drive.curve = null;
        filter.Q.setTargetAtTime(SOUND.resonance, now, 0.3);
        feedback.gain.setTargetAtTime(SOUND.feedback, now, 0.3);
      }

      // An arpeggio keeps the note, the place and the filter it was started with.
      if (arp) return;
      const note = noteAt(noteX);
      root.frequency.setTargetAtTime(note, now, 0.12);
      fifth.frequency.setTargetAtTime(note * SOUND.fifth, now, 0.15);
      pan.pan.setTargetAtTime(panAt(noteX), now, 0.08);
      if (chaotic) return;
      const y = event.clientY / innerHeight;
      filter.frequency.setTargetAtTime(cutoffAt(y), now, 0.1);
      wobble.frequency.setTargetAtTime(wobbleAt(y), now, 0.2);
    },
    { passive: true },
  );
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopArpeggio();
    volume();
  });
  for (const type of ['play', 'pause', 'ended', 'volumechange'])
    document.addEventListener(type, volume, true);
  window.addEventListener('pagehide', () => {
    stopArpeggio();
    try {
      if (enabled) sessionStorage.setItem(LEVEL, `${gain.gain.value}|${Date.now()}`);
    } catch {
      // The next page's sound comes up from the start.
    }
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
    clearTimeout(timeout);
    if (!on) stopArpeggio();
    start();
    volume();
    if (enabled) resetIdle();
  };
}
