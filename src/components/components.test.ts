import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { beforeAll, describe, expect, it } from 'vitest';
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
    expect(html).toContain(
      `srcset="/media/projects/cleopatrajeans/posters/portfolio-preview-720w.webp 720w, ${src} 1280w"`,
    );
    expect(html).toContain('width="1280" height="400"');
    expect(html).toContain('loading="lazy"');
  });

  it('crops with custom properties', async () => {
    const html = await container.renderToString(Artwork, {
      props: { src: '/media/missing.webp', alt: '', crop: [25, 0, 50, 100] },
    });
    expect(html).toContain('class="artwork cropped"');
    expect(html).toContain('--left:-50%');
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
