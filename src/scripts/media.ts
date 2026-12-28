import { media, PHONE, prefersSaveData, REDUCED_MOTION } from './lib/preferences';

/** What a browser takes for a press. */
const PRESSES = ['touchend', 'click', 'keydown'] as const;

/** Shows for a moment, in the middle of a video, what a press on its picture did. */
export function pulse(holder: Element, did: 'play' | 'pause' | 'sound') {
  const mark = holder.querySelector<HTMLElement>('.player-pulse');
  if (!mark) return;
  delete mark.dataset.pulse;
  // Laid out without it, for the animation to start over.
  mark.getBoundingClientRect();
  mark.dataset.pulse = did;
}

/**
 * Clips and films from the site's own files load only when they scroll into view and
 * pause when they leave it. Those marked `data-ambient` play by themselves, silently,
 * unless the visitor prefers reduced motion or reduced data, or has paused them.
 *
 * Each holder (`data-clip`) says what its video is doing, for the styles and for the
 * player of a video with sound (src/scripts/player.ts): `data-playing`, `data-started`
 * once it has ever played, and `data-held` while it is left for the visitor to start.
 * A silent clip is paused and played by a press on its picture or on its button.
 */
function setupClips() {
  const reducedMotion = media(REDUCED_MOTION);
  const phone = media(PHONE);
  const clips = [...document.querySelectorAll<HTMLVideoElement>('[data-clip] video')];
  const visible = new Set<HTMLVideoElement>();
  const pausedByVisitor = new WeakSet<HTMLVideoElement>();
  const automaticPauses = new WeakSet<HTMLVideoElement>();
  const started = new WeakSet<HTMLVideoElement>();
  /** Videos the browser would not start by itself (a phone that saves power). */
  const refused = new WeakSet<HTMLVideoElement>();

  /** Whether a video is left for the visitor to start. */
  const waits = (video: HTMLVideoElement) =>
    !video.hasAttribute('data-ambient') ||
    reducedMotion.matches ||
    prefersSaveData() ||
    pausedByVisitor.has(video) ||
    refused.has(video);
  function show(video: HTMLVideoElement) {
    const holder = video.closest<HTMLElement>('[data-clip]');
    if (!holder) return;
    holder.toggleAttribute('data-playing', !video.paused);
    holder.toggleAttribute('data-started', started.has(video));
    holder.toggleAttribute('data-held', video.paused && (video.ended || waits(video)));
    holder
      .querySelector('.clip-toggle')
      ?.setAttribute(
        'aria-label',
        `${video.paused ? 'Play' : 'Pause'} ${video.getAttribute('aria-label') ?? ''}`.trim(),
      );
  }
  function pause(video: HTMLVideoElement) {
    if (!video.paused) {
      automaticPauses.add(video);
      video.pause();
    }
  }
  function load(video: HTMLVideoElement) {
    const poster = phone.matches ? video.dataset.phonePoster : video.dataset.widePoster;
    if (poster && video.getAttribute('poster') !== poster) video.poster = poster;
    const src = (phone.matches ? video.dataset.phoneSrc : undefined) || video.dataset.src;
    if (src && video.getAttribute('src') !== src) video.src = src;
  }
  /** Plays a video by itself: with its sound if it was given it, silently if not allowed. */
  function start(video: HTMLVideoElement) {
    void video.play().catch((error: unknown) => {
      // Anything else is a pause that came before the video could start.
      if (!(error instanceof DOMException) || error.name !== 'NotAllowedError') return;
      if (video.muted) {
        refused.add(video);
        show(video);
        for (const type of PRESSES) document.addEventListener(type, allow, true);
      } else {
        video.muted = true;
        start(video);
      }
    });
  }
  /**
   * A phone that saves power starts no video until it is touched, and then only those it
   * is asked for in that moment. The first press starts the ones in the window, and has the
   * others loaded: that is enough for them to start by themselves when they come into it.
   * (The end of a scroll is no press: it is refused, and the next one is asked.)
   */
  function allow() {
    for (const type of PRESSES) document.removeEventListener(type, allow, true);
    for (const video of clips) {
      refused.delete(video);
      if (visible.has(video)) update(video);
      else if (!started.has(video)) video.load();
    }
  }
  function update(video: HTMLVideoElement) {
    if (!visible.has(video) || document.hidden) {
      pause(video);
      // Out of sight its sound goes too: it comes back as it began, playing silently.
      if (!visible.has(video)) video.muted = true;
      return;
    }
    load(video);
    if (waits(video)) show(video);
    else start(video);
  }
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const video = entry.target as HTMLVideoElement;
        if (entry.isIntersecting) visible.add(video);
        else visible.delete(video);
        update(video);
      }
    },
    { threshold: 0.015 },
  );

  for (const video of clips) {
    const holder = video.closest<HTMLElement>('[data-clip]');
    const toggle = holder?.querySelector<HTMLButtonElement>('.clip-toggle');
    video.addEventListener('play', () => {
      started.add(video);
      pausedByVisitor.delete(video);
      refused.delete(video);
    });
    video.addEventListener('pause', () => {
      if (!automaticPauses.delete(video) && !video.ended) pausedByVisitor.add(video);
    });
    video.addEventListener('loadeddata', () => video.classList.add('ready'));
    video.addEventListener('error', () => video.classList.remove('ready'));
    for (const type of ['play', 'pause', 'ended']) {
      video.addEventListener(type, () => show(video));
    }
    /** Pauses a clip that plays, plays one that does not. */
    const flip = () => {
      if (!video.paused) {
        video.pause();
        return;
      }
      load(video);
      void video.play().catch(() => {});
    };
    toggle?.addEventListener('click', flip);
    // The picture is the larger button: the small one is for the keyboard, and says
    // what a press will do.
    if (toggle) {
      holder?.addEventListener('click', (event) => {
        if (event.target instanceof Element && event.target.closest('button, a')) return;
        flip();
        pulse(holder, video.paused ? 'pause' : 'play');
      });
    }
    observer.observe(video);
  }
  document.addEventListener('visibilitychange', () => visible.forEach(update));
  phone.addEventListener('change', () => visible.forEach(update));
  reducedMotion.addEventListener('change', () => {
    for (const video of visible) {
      if (reducedMotion.matches) pause(video);
      else update(video);
    }
  });

  // The player of a video with sound is fetched only by a page that has one. Without
  // it, the browser's own controls.
  const players = clips.filter((video) => video.closest('[data-player]'));
  if (players.length) {
    import('./player')
      .then(({ setupPlayers }) => setupPlayers(pulse))
      .catch(() => {
        for (const video of players) video.controls = true;
      });
  }
}

/** A slideshow that advances while visible, with previous/pause/next controls. */
function setupSlideshow(gallery: HTMLElement) {
  const reducedMotion = media(REDUCED_MOTION);
  const slides = [...gallery.querySelectorAll<HTMLElement>('.slide')];
  const toggle = gallery.querySelector<HTMLButtonElement>('[data-pause]');
  let index = 0;
  let timer = 0;
  let visible = false;
  let paused = reducedMotion.matches;

  function show(next: number) {
    const current = slides[index];
    if (current) current.hidden = true;
    index = (next + slides.length) % slides.length;
    const upcoming = slides[index];
    if (upcoming) upcoming.hidden = false;
  }
  function schedule() {
    clearInterval(timer);
    if (toggle) {
      toggle.textContent = paused ? 'Play' : 'Pause';
      toggle.setAttribute('aria-label', paused ? 'Play slideshow' : 'Pause slideshow');
    }
    if (!paused && visible && !document.hidden) {
      timer = window.setInterval(() => show(index + 1), Number(gallery.dataset.interval) * 1000);
    }
  }
  function step(direction: number) {
    paused = true;
    show(index + direction);
    schedule();
  }
  gallery.querySelector('[data-prev]')?.addEventListener('click', () => step(-1));
  gallery.querySelector('[data-next]')?.addEventListener('click', () => step(1));
  toggle?.addEventListener('click', () => {
    paused = !paused;
    schedule();
  });
  gallery.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      event.preventDefault();
      step(event.key === 'ArrowRight' ? 1 : -1);
    }
  });
  new IntersectionObserver((entries) => {
    const entry = entries.at(-1);
    if (!entry) return;
    visible = entry.isIntersecting;
    schedule();
  }).observe(gallery);
  reducedMotion.addEventListener('change', () => {
    if (reducedMotion.matches) {
      paused = true;
      schedule();
    }
  });
  document.addEventListener('visibilitychange', schedule);
}

/** An image sequence encoded as video: the range input (or the mouse) scrubs it. */
function setupSequence(sequence: HTMLElement) {
  const reducedMotion = media(REDUCED_MOTION);
  const video = sequence.querySelector('video');
  const slider = sequence.querySelector('input');
  if (!video || !slider) return;
  const last = Number(slider.max);
  const seek = () => {
    if (!video.hasAttribute('src') && video.dataset.src) {
      video.preload = 'auto';
      video.src = video.dataset.src;
    }
    if (Number.isFinite(video.duration)) {
      video.currentTime = (Number(slider.value) / (last + 1)) * video.duration;
    }
  };
  video.addEventListener('loadedmetadata', seek);
  video.addEventListener('loadeddata', () => video.classList.add('ready'));
  slider.addEventListener('input', seek);
  sequence.addEventListener('pointermove', (event) => {
    if (event.pointerType !== 'mouse' || event.target === slider || reducedMotion.matches) return;
    const rect = sequence.getBoundingClientRect();
    const position = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    slider.value = String(Math.round(last * position));
    seek();
  });
}

export function setupMedia() {
  setupClips();
  document.querySelectorAll<HTMLElement>('[data-slides]').forEach(setupSlideshow);
  document.querySelectorAll<HTMLElement>('[data-sequence]').forEach(setupSequence);
}
