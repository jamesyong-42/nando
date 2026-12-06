import type VimeoPlayer from '@vimeo/player';
import { media, prefersSaveData, REDUCED_MOTION } from './lib/preferences';

interface FilmSession {
  frame: HTMLIFrameElement;
  automatic: boolean;
  timeout: number;
  player?: VimeoPlayer;
}

/**
 * Films without a local MP4 play through Vimeo. The poster is a plain link to Vimeo,
 * so it works without JavaScript. With JavaScript the player opens in place, muted
 * autoplay only if the panel asks for it and the visitor allows motion and data use.
 * If Vimeo has not answered after 8 seconds, the poster falls back to the link.
 */
function setupFilm(
  film: HTMLElement,
  poster: HTMLAnchorElement,
  controls: HTMLElement,
  closeButton: HTMLButtonElement,
) {
  const reducedMotion = media(REDUCED_MOTION);
  let session: FilmSession | undefined;
  let visible = false;
  let dismissed = false;
  let unavailable = false;

  function close(restoreFocus = false) {
    if (!session) return;
    const { frame, player, timeout } = session;
    session = undefined;
    clearTimeout(timeout);
    if (player) void player.destroy().catch(() => {});
    frame.remove();
    controls.hidden = true;
    film.removeAttribute('aria-busy');
    poster.hidden = false;
    if (restoreFocus) poster.focus({ preventScroll: true });
  }

  async function open(automatic: boolean) {
    if (session || unavailable) return;
    const frame = document.createElement('iframe');
    const options = new URLSearchParams({
      autoplay: '1',
      muted: automatic ? '1' : '0',
      loop: film.hasAttribute('data-loop') ? '1' : '0',
      playsinline: '1',
      dnt: '1',
    });
    frame.title = film.dataset.label || 'Project film';
    frame.src = `https://player.vimeo.com/video/${film.dataset.film ?? ''}?${options.toString()}`;
    frame.allow = 'autoplay; fullscreen; picture-in-picture';
    frame.allowFullscreen = true;
    frame.tabIndex = -1;

    function fallback() {
      if (session?.frame !== frame) return;
      unavailable = true;
      const restoreFocus =
        controls.contains(document.activeElement) || document.activeElement === frame;
      close(restoreFocus);
      film.classList.add('film-unavailable');
      poster.setAttribute('aria-label', `Watch ${frame.title} on Vimeo`);
      const icon = poster.querySelector('.play-icon');
      if (icon) icon.textContent = 'Watch on Vimeo';
    }

    const attempt: FilmSession = { frame, automatic, timeout: window.setTimeout(fallback, 8000) };
    session = attempt;
    film.setAttribute('aria-busy', 'true');
    frame.addEventListener('error', fallback, { once: true });
    film.insertBefore(frame, controls);
    controls.hidden = false;
    if (!automatic) closeButton.focus({ preventScroll: true });
    try {
      const { default: Player } = await import('@vimeo/player');
      if (session !== attempt) return;
      const player = new Player(frame);
      attempt.player = player;
      await player.ready();
      if (session !== attempt) return;
      player.on('error', fallback);
      clearTimeout(attempt.timeout);
      frame.classList.add('ready');
      frame.removeAttribute('tabindex');
      if (document.activeElement === poster) frame.focus({ preventScroll: true });
      poster.hidden = true;
      film.removeAttribute('aria-busy');
    } catch {
      fallback();
    }
  }

  function sync() {
    if (document.hidden || !visible) {
      close();
      return;
    }
    const allowAutoplay = !reducedMotion.matches && !prefersSaveData();
    if (session?.automatic && !allowAutoplay) close();
    if (allowAutoplay && !dismissed && film.hasAttribute('data-autoplay')) void open(true);
  }

  function dismiss() {
    dismissed = true;
    close(true);
  }

  poster.addEventListener('click', (event) => {
    if (unavailable || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (session?.automatic) close();
    void open(false);
  });
  closeButton.addEventListener('click', dismiss);
  film.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && session) dismiss();
  });
  new IntersectionObserver(
    (entries) => {
      const entry = entries.at(-1);
      if (!entry) return;
      visible = entry.isIntersecting;
      sync();
    },
    { threshold: 0.12 },
  ).observe(film);
  reducedMotion.addEventListener('change', sync);
  document.addEventListener('visibilitychange', sync);
}

export function setupFilms() {
  for (const film of document.querySelectorAll<HTMLElement>('[data-film]')) {
    const poster = film.querySelector<HTMLAnchorElement>('.film-poster');
    const controls = film.querySelector<HTMLElement>('.film-controls');
    const closeButton = controls?.querySelector('button');
    if (poster && controls && closeButton) setupFilm(film, poster, controls, closeButton);
  }
}
