import { describe, expect, it } from 'vitest';
import { travelOf } from '../../src/lib/panel-effects.ts';
import { project } from '../../src/lib/schema.ts';
import {
  addPanel,
  converted,
  duplicatePanel,
  fitHeight,
  mediaIn,
  newClip,
  newCopy,
  newFilm,
  newImage,
  newProject,
  placeable,
  newSlides,
  phoneColumn,
  phoneReorder,
  switched,
  removePanel,
  restack,
  stack,
  vimeoId,
  withField,
  withFrame,
  withKey,
  type PanelDoc,
  type ProjectDoc,
} from './document.ts';

function page(): ProjectDoc {
  let doc = newProject('A Page', 3);
  for (const item of [
    newCopy(10, 10),
    newImage('/media/projects/a-page/images/one.webp', [0, 100, 400, 300]),
    newFilm({ vimeo: '123' }, [0, 500, 640, 360]),
  ]) {
    doc = addPanel(doc, item).doc;
  }
  return doc;
}

describe('a new page and what is added to it', () => {
  it('is a project the site accepts', () => {
    expect(project.safeParse(newProject('A Page', 3)).success).toBe(true);
    const full = addPanel(
      page(),
      newClip('/media/projects/a-page/videos/clips/c.mp4', undefined, [0, 0, 100, 100]),
    );
    expect(project.safeParse(full.doc).success).toBe(true);
  });

  it('can be composed on phones from the start, one thing under the other', () => {
    const doc = page();
    expect(placeable(doc, 'phone')).toBe(true);
    const frames = doc.panels.map((item) => item.phoneFrame);
    expect(frames.every(Boolean)).toBe(true);
    for (const [at, frame] of frames.entries()) {
      const above = frames[at - 1];
      if (frame && above) expect(frame[1]).toBeGreaterThanOrEqual(above[1] + above[3]);
    }
  });

  it('puts each new panel on top, and says where it is', () => {
    const doc = page();
    expect(doc.panels.map((item) => item.layer)).toEqual([1, 2, 3]);
    expect(addPanel(doc, newCopy(0, 0)).index).toBe(3);
  });

  it('grows the page to hold what is added, and never shrinks it', () => {
    const doc = addPanel(page(), newImage('/media/x.webp', [0, 3000, 100, 100])).doc;
    expect(doc.height).toBe(3210);
    expect(fitHeight(removePanel(doc, 3), 'desktop').height).toBe(3210);
  });

  it('gives a new panel a place on a phone canvas, under what is there', () => {
    const doc: ProjectDoc = {
      ...newProject('A Page', 3),
      phoneLayout: { height: 500 },
      panels: [{ ...newCopy(10, 10), desktopOnly: true }],
    };
    const one = addPanel(doc, newImage('/media/x.webp', [0, 0, 400, 200]));
    expect(one.doc.panels[1]?.phoneFrame).toEqual([16, 24, 288, 144]);
    const two = addPanel(one.doc, newImage('/media/y.webp', [0, 0, 400, 400]));
    expect(two.doc.panels[2]?.phoneFrame).toEqual([16, 192, 288, 288]);
    expect(two.doc.phoneLayout?.height).toBe(520);
  });
});

describe('changes', () => {
  it('leave the document they start from as it was', () => {
    const doc = page();
    const before = JSON.stringify(doc);
    withFrame(doc, 1, [5.04, 6, 7, 8], 'desktop');
    withField(doc, 1, 'alt', 'A picture');
    duplicatePanel(doc, 1);
    restack(doc, 0, 'front');
    removePanel(doc, 0);
    expect(JSON.stringify(doc)).toBe(before);
  });

  it('place a panel on either layout', () => {
    const doc = page();
    expect(withFrame(doc, 1, [5.04, 6, 7, 8], 'desktop').panels[1]?.frame).toEqual([5, 6, 7, 8]);
    const phone = withFrame(doc, 1, [1, 2, 3, 4], 'phone').panels[1];
    expect(phone?.phoneFrame).toEqual([1, 2, 3, 4]);
    expect(phone?.frame).toEqual([0, 100, 400, 300]);
  });

  it('set a field, and remove it when it is given no value', () => {
    const doc = withField(page(), 0, 'pullquote', true);
    expect(doc.panels[0]).toHaveProperty('pullquote', true);
    expect(withField(doc, 0, 'pullquote', undefined).panels[0]).not.toHaveProperty('pullquote');
  });

  it('copy a panel beside itself, on top', () => {
    const { doc, index } = duplicatePanel(page(), 1);
    expect(index).toBe(3);
    expect(doc.panels[3]).toMatchObject({ type: 'image', frame: [20, 120, 400, 300], layer: 4 });
  });
});

describe('the stack', () => {
  it('moves one panel and keeps the order of the others', () => {
    const doc = page();
    expect(stack(doc)).toEqual([0, 1, 2]);
    expect(stack(restack(doc, 0, 'front'))).toEqual([1, 2, 0]);
    expect(stack(restack(doc, 0, 'forward'))).toEqual([1, 0, 2]);
    expect(stack(restack(doc, 2, 'back'))).toEqual([2, 0, 1]);
    expect(stack(restack(doc, 2, 'backward'))).toEqual([0, 2, 1]);
    expect(restack(doc, 2, 'front')).toBe(doc);
  });

  it('breaks a tie between panels on one layer', () => {
    const doc = page();
    const tied = { ...doc, panels: doc.panels.map((item) => ({ ...item, layer: 5 })) };
    expect(stack(restack(tied, 0, 'forward'))).toEqual([1, 0, 2]);
  });
});

describe('what is read from the page', () => {
  it('finds a Vimeo number in a link or by itself', () => {
    expect(vimeoId(' 456409469 ')).toBe('456409469');
    expect(vimeoId('https://vimeo.com/456409469')).toBe('456409469');
    expect(vimeoId('https://player.vimeo.com/video/456409469?h=abc')).toBe('456409469');
    expect(vimeoId('https://example.com/1')).toBeUndefined();
  });

  it('finds every media path a document refers to', () => {
    const doc = addPanel(page(), newClip('/media/c.mp4', '/media/c.webp', [0, 0, 10, 10])).doc;
    expect([...mediaIn(doc)].sort()).toEqual([
      '/media/c.mp4',
      '/media/c.webp',
      '/media/projects/a-page/images/one.webp',
    ]);
  });
});

describe('films', () => {
  const box = [0, 0, 640, 360] as const;

  it('are from Vimeo, from a file, or both, and nothing else', () => {
    const page = (item: ReturnType<typeof newFilm>) => addPanel(newProject('A Page', 1), item).doc;
    expect(project.safeParse(page(newFilm({ vimeo: '123' }, box))).success).toBe(true);
    // One from a file plays by itself and goes round; one from Vimeo waits to be pressed.
    expect(newFilm({ src: '/media/a.mp4' }, box)).toMatchObject({ autoplay: true, loop: true });
    expect(newFilm({ vimeo: '123' }, box)).not.toHaveProperty('autoplay');
    expect(
      project.safeParse(page(newFilm({ src: '/media/a.mp4', duration: 61 }, box))).success,
    ).toBe(true);
    expect(
      project.safeParse(page(newFilm({ vimeo: '123', src: '/media/a.mp4' }, box))).success,
    ).toBe(true);
    const neither = project.safeParse(page(newFilm({}, box)));
    expect(neither.success).toBe(false);
    expect(JSON.stringify(neither.error?.issues)).toContain('video file');
  });

  it('become clips and clips films, where they stand', () => {
    const clip = {
      ...newClip('/media/projects/p/videos/clips/a.mp4', '/media/a.webp', box),
      phoneOrder: 3,
      layer: 7,
    };
    const film = converted(clip, '/media/projects/p/videos/films/a.mp4');
    expect(film).toEqual({
      type: 'film',
      label: 'Motion clip',
      poster: '/media/a.webp',
      src: '/media/projects/p/videos/films/a.mp4',
      autoplay: true,
      loop: true,
      frame: [0, 0, 640, 360],
      layer: 7,
      phoneOrder: 3,
      parallax: true,
    });
    expect(converted(film, '/media/projects/p/videos/clips/a.mp4')).toEqual(clip);
    expect(project.safeParse(addPanel(newProject('A Page', 1), film).doc).success).toBe(true);
  });
});

describe('the phone’s column', () => {
  const doc = (): ProjectDoc => {
    const base = page();
    return {
      ...base,
      panels: base.panels.map((item, index) =>
        index === 0
          ? { ...item, phoneOrder: 3 }
          : index === 1
            ? { ...item, desktopOnly: true }
            : item,
      ),
    };
  };

  it('runs by each panel’s place, without what phones do not show', () => {
    expect(phoneColumn(page())).toEqual([0, 1, 2]);
    expect(phoneColumn(doc())).toEqual([0, 2]);
  });

  it('moves a panel before another, or to the end, and numbers the column', () => {
    const moved = phoneReorder(doc(), 2, 0);
    expect(phoneColumn(moved)).toEqual([2, 0]);
    expect(moved.panels.map((item) => item.phoneOrder)).toEqual([2, undefined, 1]);
    expect(phoneColumn(phoneReorder(moved, 2, undefined))).toEqual([0, 2]);
  });

  it('holds a slideshow the site accepts', () => {
    const slides = newSlides(['/media/a.webp', '/media/b.webp'], [0, 0, 400, 300]);
    expect(project.safeParse(addPanel(page(), slides).doc).success).toBe(true);
  });
});

describe('the effects of a panel', () => {
  it('a picture or a video added here travels gently; a text does not', () => {
    const box = [0, 0, 400, 300] as const;
    for (const item of [
      newImage('/media/x.webp', [...box]),
      newClip('/media/c.mp4', undefined, [...box]),
      newFilm({ vimeo: '123' }, [...box]),
      newSlides(['/media/x.webp'], [...box]),
    ]) {
      expect(travelOf(item, 'desktop')).toBe('gentle');
      expect(travelOf(item, 'phone')).toBe('gentle');
      expect(project.safeParse(addPanel(page(), item).doc).success).toBe(true);
    }
    expect(travelOf(newCopy(0, 0), 'desktop')).toBeUndefined();
  });

  it('a switch turned there and back leaves the file as it was', () => {
    const picture = newImage('/media/x.webp', [0, 0, 400, 300]);
    const still = withKey(picture, 'parallax', undefined);
    const moving = withKey(still, 'motion', { y: -100 });
    const travels = (item: PanelDoc) => travelOf(item, 'desktop') !== undefined;
    expect(switched(still, 'parallax', true, travels)).toBe(true);
    expect(switched(picture, 'parallax', false, travels)).toBeUndefined();
    expect(switched(moving, 'parallax', false, travels)).toBe(false);
    expect(switched(withKey(moving, 'parallax', false), 'parallax', true, travels)).toBeUndefined();
  });
});
