import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { beforeAll, describe, expect, it } from 'vitest';
import { imageInfo } from '../lib/images';
import type { Panel } from '../lib/portfolio';
import Artwork from './Artwork.astro';
import RichCopy from './RichCopy.astro';
import ShowcasePanel from './ShowcasePanel.astro';

let container: AstroContainer;
beforeAll(async () => {
  container = await AstroContainer.create();
});

describe('RichCopy', () => {
  it('renders one paragraph per string and *highlights* as <em>', async () => {
    const html = await container.renderToString(RichCopy, {
      props: { paragraphs: ['A story of *friendship and hope*.', 'Second.'] },
    });
    expect(html).toContain('<p>A story of <em>friendship and hope</em>.</p>');
    expect(html).toContain('<p>Second.</p>');
  });
});

describe('Artwork', () => {
  it('adds the small rendition to srcset when one exists', async () => {
    const src = '/media/projects/cleopatrajeans/posters/portfolio-preview.webp';
    const html = await container.renderToString(Artwork, { props: { src, alt: '' } });
    // (The picture's own size is whatever its file has: a poster is made again with its video.)
    const info = imageInfo(src);
    expect(info?.small).toBe('/media/projects/cleopatrajeans/posters/portfolio-preview-720w.webp');
    expect(html).toContain(`srcset="${info?.small} 720w, ${src} ${info?.width}w"`);
    expect(html).toContain(`width="${info?.width}" height="${info?.height}"`);
    expect(html).toContain('loading="lazy"');
  });

  it('crops with custom properties', async () => {
    const html = await container.renderToString(Artwork, {
      props: { src: '/media/missing.webp', alt: '', crop: [25, 0, 50, 100] },
    });
    // A phone shows the desktop's crop unless it has one of its own.
    expect(html).toContain('class="artwork cropped phone-cropped"');
    expect(html).toContain('--left:-50%');
    expect(html).toContain('--phone-left:-50%');
  });

  it('leaves the desktop as it is for a picture only a phone crops', async () => {
    const html = await container.renderToString(Artwork, {
      props: { src: '/media/missing.webp', alt: '', phoneCrop: [25, 0, 50, 100] },
    });
    // Not `cropped`: that stretches the picture over its frame on every screen.
    expect(html).toContain('class="artwork phone-cropped"');
    expect(html).toContain('--phone-left:-50%');
    expect(html).toContain('--left:0%');
  });

  it('marks a picture that is not cropped as neither', async () => {
    const html = await container.renderToString(Artwork, {
      props: { src: '/media/missing.webp', alt: '' },
    });
    expect(html).toContain('class="artwork"');
  });
});

describe('ShowcasePanel films', () => {
  const film = {
    type: 'film',
    vimeo: '456409469',
    label: 'The Penguin and the Whale',
    poster: '/media/projects/peguinandwhale/posters/film-the-penguin-and-the-whale.webp',
    frame: [0, 0, 1024, 576],
    layer: 1,
    autoplay: false,
    loop: false,
  } satisfies Panel;

  it('plays a local MP4 natively once it exists in public/', async () => {
    const html = await container.renderToString(ShowcasePanel, {
      props: {
        index: 0,
        panel: {
          ...film,
          src: '/media/projects/peguinandwhale/videos/films/the-penguin-and-the-whale.mp4',
        },
      },
    });
    expect(html).toContain('class="local-film"');
    expect(html).not.toContain('data-film=');
    // It starts silent, under the page's own controls: the browser's are not asked for.
    expect(html).toContain('data-player');
    expect(html).toMatch(/<video[^>]* muted/);
    expect(html).not.toMatch(/<video[^>]* controls/);
    expect(html).toContain('Sound: <span data-player-said>Off</span>');
  });

  it('falls back to Vimeo while the original is missing', async () => {
    const html = await container.renderToString(ShowcasePanel, {
      props: {
        index: 0,
        panel: { ...film, src: '/media/projects/peguinandwhale/videos/films/not-yet.mp4' },
      },
    });
    expect(html).toContain('data-film="456409469"');
    expect(html).toContain('href="https://vimeo.com/456409469"');
  });
});

describe('ShowcasePanel cards', () => {
  const position = { frame: [18, 1080, 484, 275], layer: 5 } satisfies Partial<Panel>;
  const picture = {
    ...position,
    type: 'image',
    src: '/media/projects/bmwmseries/images/orange-1m.webp',
    alt: 'An orange BMW 1M.',
  } satisfies Panel;
  const render = (panel: Panel) =>
    container.renderToString(ShowcasePanel, { props: { index: 1, panel } });

  it('frames a picture that stands on the page, for it to lean in', async () => {
    const html = await render(picture);
    expect(html).toContain('data-card="framed"');
    expect(html).toMatch(/<div class="card-frame"[^>]*>\s*<picture/);
  });

  it('tells apart a picture that runs off the sides of the page', async () => {
    const html = await render({ ...picture, frame: [-2, 420, 1028, 720] });
    expect(html).toContain('data-card="bleed"');
    expect(html).toContain('class="card-frame"');
  });

  it('makes a card of a silent loop, in the frame it has', async () => {
    const html = await render({
      ...position,
      type: 'clip',
      src: '/media/projects/bmwmseries/videos/clips/heliport.mp4',
      label: 'A heliport',
      loop: true,
      autoplay: true,
      muted: true,
    });
    expect(html).toContain('data-card="framed"');
    expect(html).not.toContain('card-frame');
    // Its picture pauses and plays it; the small button says which.
    expect(html).toContain('class="media-control clip-toggle"');
    expect(html).not.toContain('data-player');
  });

  it('gives a loop with sound a player, and leaves it to the page', async () => {
    const html = await render({
      ...position,
      type: 'clip',
      src: '/media/projects/bmwmseries/videos/clips/heliport.mp4',
      label: 'A heliport',
      loop: true,
      autoplay: true,
      muted: false,
    });
    expect(html).not.toContain('data-card');
    expect(html).toContain('data-player');
    // It starts silent all the same: nothing else may play by itself.
    expect(html).toMatch(/<video[^>]* muted/);
    expect(html).not.toMatch(/<video[^>]* controls/);
    expect(html).toContain('aria-label="Seek: A heliport"');
    expect(html).not.toContain('clip-toggle');
  });

  it('lets a cut-out and a drawing lean whole, without a canvas', async () => {
    for (const src of [
      '/media/projects/haiermien/images/mushroom-hat-characters.webp',
      '/media/projects/bmwmseries/images/launch-art.svg',
    ]) {
      const html = await render({ ...picture, src });
      expect(html).not.toContain('data-card');
      expect(html).toContain('data-lean="whole"');
      expect(html).toContain('class="card-frame"');
    }
  });

  it('frames an animation, for it to lean in as its neighbours do', async () => {
    const html = await render({ ...picture, src: '/media/projects/a/images/turn.gif' });
    expect(html).not.toContain('data-card');
    expect(html).toContain('data-lean="frame"');
    expect(html).toMatch(/<div class="card-frame"[^>]*>\s*<picture/);
  });
});

describe('ShowcasePanel effects', () => {
  const picture = {
    frame: [18, 1080, 484, 275],
    layer: 5,
    type: 'image',
    src: '/media/projects/bmwmseries/images/orange-1m.webp',
    alt: 'An orange BMW 1M.',
  } satisfies Panel;
  const render = (panel: Panel) =>
    container.renderToString(ShowcasePanel, { props: { index: 1, panel } });

  it('a panel that says nothing leans and rises, and stands still in the scroll', async () => {
    const html = await render(picture);
    expect(html).toContain('data-lean="frame"');
    expect(html).toContain('data-rise="desktop phone"');
    expect(html).not.toContain('data-desk-motion');
  });

  it('each switch takes its effect away', async () => {
    const html = await render({
      ...picture,
      motion: { y: -100 },
      phoneMotion: { y: -100 },
      parallax: false,
      tilt: false,
      rise: false,
    });
    // It is still a card: a canvas flexes it with the scroll.
    expect(html).toContain('data-card="framed"');
    expect(html).not.toMatch(/data-(lean|rise|desk-motion|phone-motion)/);
  });

  it('gives the gentle travel to one that is given the parallax and has none', async () => {
    const html = await render({ ...picture, phoneMotion: { y: -20 }, parallax: true });
    expect(html).toContain('data-desk-motion="gentle"');
    expect(html).toMatch(/data-phone-motion="[^"]*-20/);
  });
});
