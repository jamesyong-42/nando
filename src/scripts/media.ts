const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const phone = matchMedia('(max-width: 700px)');
const connection = (navigator as Navigator & { connection?: { saveData: boolean } }).connection;

function setupClips() {
  const clips = [...document.querySelectorAll<HTMLVideoElement>('[data-clip] video')];
  const visible = new Set<HTMLVideoElement>();
  const pausedByVisitor = new WeakSet<HTMLVideoElement>();
  const automaticPauses = new WeakSet<HTMLVideoElement>();
  const started = new WeakSet<HTMLVideoElement>();

  function pause(video: HTMLVideoElement) {
    if (!video.paused) {
      automaticPauses.add(video);
      video.pause();
    }
  }
  function load(video: HTMLVideoElement) {
    const poster = phone.matches ? video.dataset.phonePoster : video.dataset.widePoster;
    if (poster && video.getAttribute('poster') !== poster) video.poster = poster;
    const src = (phone.matches && video.dataset.phoneSrc) || video.dataset.src;
    if (src && video.getAttribute('src') !== src) video.src = src;
  }
  function update(video: HTMLVideoElement) {
    if (!visible.has(video) || document.hidden) {
      pause(video);
      return;
    }
    load(video);
    if (
      !video.hasAttribute('data-ambient') ||
      reducedMotion.matches ||
      connection?.saveData ||
      pausedByVisitor.has(video)
    )
      return;
    if (video.hasAttribute('data-film-file') && !started.has(video)) video.muted = true;
    if (video.muted) void video.play().catch(() => {});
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
    const toggle = video.parentElement?.querySelector<HTMLButtonElement>('.clip-toggle');
    video.addEventListener('play', () => {
      started.add(video);
      pausedByVisitor.delete(video);
    });
    video.addEventListener('pause', () => {
      if (!automaticPauses.delete(video) && !video.ended) pausedByVisitor.add(video);
    });
    video.addEventListener('loadeddata', () => video.classList.add('ready'));
    video.addEventListener('error', () => video.classList.remove('ready'));
    for (const event of ['play', 'pause', 'ended']) {
      video.addEventListener(event, () => {
        if (toggle) toggle.textContent = video.paused ? 'Play' : 'Pause';
      });
    }
    toggle?.addEventListener('click', () => {
      if (!video.paused) {
        pausedByVisitor.add(video);
        video.pause();
        return;
      }
      pausedByVisitor.delete(video);
      load(video);
      void video.play().catch(() => {});
    });
    observer.observe(video);
  }
  document.addEventListener('visibilitychange', () => visible.forEach(update));
  phone.addEventListener('change', () => visible.forEach(update));
  reducedMotion.addEventListener('change', () => {
    visible.forEach((video) => {
      if (reducedMotion.matches) pause(video);
      else update(video);
    });
  });
}

function setupSlides() {
  document.querySelectorAll<HTMLElement>('[data-slides]').forEach((gallery) => {
    const slides = [...gallery.querySelectorAll<HTMLElement>('.slide')];
    const toggle = gallery.querySelector<HTMLButtonElement>('[data-pause]');
    let index = 0,
      timer = 0,
      visible = false,
      paused = reducedMotion.matches;
    function show(next: number) {
      slides[index].hidden = true;
      index = (next + slides.length) % slides.length;
      slides[index].hidden = false;
    }
    function schedule() {
      clearInterval(timer);
      if (toggle) {
        toggle.textContent = paused ? 'Play' : 'Pause';
        toggle.setAttribute('aria-label', paused ? 'Play slideshow' : 'Pause slideshow');
      }
      if (!paused && visible && !document.hidden)
        timer = window.setInterval(() => show(index + 1), Number(gallery.dataset.interval) * 1000);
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
    new IntersectionObserver(([entry]) => {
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
  });
}

function setupSequences() {
  document.querySelectorAll<HTMLElement>('[data-sequence]').forEach((sequence) => {
    const video = sequence.querySelector('video');
    const slider = sequence.querySelector('input');
    if (!video || !slider) return;
    const last = Number(slider.max);
    const seek = () => {
      if (!video.hasAttribute('src') && video.dataset.src) {
        video.preload = 'auto';
        video.src = video.dataset.src;
      }
      if (Number.isFinite(video.duration))
        video.currentTime = (Number(slider.value) / (last + 1)) * video.duration;
    };
    video.addEventListener('loadedmetadata', seek);
    video.addEventListener('loadeddata', () => video.classList.add('ready'));
    slider.addEventListener('input', seek);
    sequence.addEventListener('pointermove', (event) => {
      if (event.pointerType !== 'mouse' || event.target === slider || reducedMotion.matches) return;
      const rect = sequence.getBoundingClientRect();
      slider.value = String(
        Math.round(last * Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width))),
      );
      seek();
    });
  });
}

setupClips();
setupSlides();
setupSequences();
