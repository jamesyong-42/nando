const scale = [130.81, 146.83, 164.81, 196, 220, 261.63, 293.66, 329.63, 392, 440, 523.25];

// The visitor's first click creates the audio graph. Pointer position selects a
// pentatonic note and filter cutoff. Faster movements sweep through an arpeggio.
function createInstrument() {
  const audio = new AudioContext();
  const root = audio.createOscillator(),
    fifth = audio.createOscillator();
  const filter = audio.createBiquadFilter(),
    vibrato = audio.createOscillator(),
    depth = audio.createGain();
  const delay = audio.createDelay(),
    feedback = audio.createGain(),
    sweep = audio.createOscillator(),
    sweepDepth = audio.createGain();
  const pan = audio.createStereoPanner(),
    gain = audio.createGain();
  root.type = 'sine';
  fifth.type = 'triangle';
  fifth.detune.value = 8;
  root.frequency.value = scale[0];
  fifth.frequency.value = scale[0] * 1.498;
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
  let enabled = false,
    idle = false,
    noteX = 0.5,
    step = 0,
    arp = 0,
    timeout = 0;
  let last: { x: number; y: number; time: number } | undefined;
  function stopArpeggio() {
    clearInterval(arp);
    arp = 0;
  }
  function volume() {
    const now = audio.currentTime;
    const audibleFilm = [...document.querySelectorAll('video')].some(
      (v) => !v.paused && !v.muted && v.volume > 0,
    );
    const play = enabled && !idle && !document.hidden && !audibleFilm;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setTargetAtTime(play ? 0.14 : 0.0001, now, play ? 0.62 : 0.15);
    if (!play) stopArpeggio();
  }
  function selectNote(index: number) {
    const frequency = scale[Math.min(scale.length - 1, Math.max(0, index))];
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
          selectNote(Math.floor(noteX * (scale.length - 4)) + [0, 2, 4, 7][step++ % 4]);
        }, 140);
      } else if (speed < 0.2) stopArpeggio();
      if (!arp) selectNote(Math.floor(noteX * scale.length));
      pan.pan.setTargetAtTime(noteX * 1.6 - 0.8, audio.currentTime, 0.08);
      filter.frequency.setTargetAtTime(150 + y * y * 2250, audio.currentTime, 0.1);
      filter.Q.setTargetAtTime(speed > 2.8 ? 18 : 4.5, audio.currentTime, 0.2);
      sweep.frequency.setTargetAtTime(arp ? 1.5 : 0.35, audio.currentTime, 0.2);
      feedback.gain.setTargetAtTime(speed > 2.8 ? 0.75 : 0.45, audio.currentTime, 0.2);
      vibrato.frequency.setTargetAtTime(speed > 2.8 ? 15 : 0.5 + 6 * y, audio.currentTime, 0.2);
    },
    { passive: true },
  );
  document.addEventListener('visibilitychange', volume);
  for (const event of ['play', 'pause', 'volumechange'])
    document.addEventListener(event, volume, true);
  window.addEventListener('pagehide', () => {
    stopArpeggio();
    void audio.suspend();
  });
  window.addEventListener('pageshow', () => {
    if (enabled && audio.state === 'suspended') void audio.resume().then(volume);
  });
  return async (on: boolean) => {
    if (on) await audio.resume();
    enabled = on;
    idle = false;
    last = undefined;
    clearTimeout(timeout);
    volume();
    if (enabled) resetIdle();
  };
}

export function setupSound() {
  const buttons = [...document.querySelectorAll<HTMLButtonElement>('[data-sound]')];
  if (typeof AudioContext === 'undefined') return;
  let instrument: ReturnType<typeof createInstrument> | undefined;
  let active = false,
    pending = false;
  async function toggle() {
    if (pending) return;
    pending = true;
    try {
      instrument ??= createInstrument();
      await instrument(!active);
      active = !active;
      for (const button of buttons) {
        button.setAttribute('aria-pressed', String(active));
        const state = button.querySelector('[data-sound-state]');
        if (state) state.textContent = active ? 'On' : 'Off';
      }
    } finally {
      pending = false;
    }
  }
  for (const button of buttons) {
    button.hidden = false;
    button.addEventListener('click', toggle);
  }
}
