import { describe, expect, it } from 'vitest';
import { travelOf } from '../../src/lib/panel-effects.ts';
import { project } from '../../src/lib/schema.ts';
import {
  addPanel,
  angleOf,
  converted,
  duplicatePanel,
  fitHeight,
  highlighted,
  MEASURES,
  mediaIn,
  newClip,
  newCopy,
  newFilm,
  newImage,
  newProject,
  placeable,
  newSlides,
  phoneColumn,
  phonePlace,
  phoneReorder,
  screensOf,
  styleOf,
  switched,
  removePanel,
  restack,
  stack,
  vimeoId,
  withAngle,
  withField,
  withFrame,
  withKey,
  withoutHighlights,
  withScreens,
  withStyle,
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
      angle: -8,
      radius: 4,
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
      angle: -8,
      parallax: true,
      radius: 4,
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

describe('the screens a panel is shown on', () => {
  /** The first panel as the original's pull quotes are: for the desktop, with no place on phones. */
  const quoted = (): ProjectDoc => {
    const base = page();
    return {
      ...base,
      panels: base.panels.map((item, index) =>
        index === 0 ? { ...withKey(item, 'phoneFrame', undefined), desktopOnly: true } : item,
      ),
    };
  };
  const first = (doc: ProjectDoc) => doc.panels[0] ?? newCopy(0, 0);

  it('are both, the desktop’s or a phone’s', () => {
    const doc = page();
    expect(screensOf(doc, first(doc))).toBe('all');
    expect(screensOf(doc, { ...first(doc), desktopOnly: true })).toBe('desktop');
    expect(screensOf(doc, { ...first(doc), phoneOnly: true })).toBe('phone');
  });

  it('are the desktop’s alone for a panel without a place on the phone’s canvas', () => {
    const doc = quoted();
    const unplaced = withKey(first(doc), 'desktopOnly', undefined);
    expect(screensOf(doc, unplaced)).toBe('desktop');
    // In a phone’s column nothing has a place, and everything is shown.
    expect(screensOf(withKey(doc, 'phoneLayout', undefined), unplaced)).toBe('all');
  });

  it('give a panel a place on phones when it is to be shown there', () => {
    for (const screens of ['all', 'phone'] as const) {
      const shown = withScreens(quoted(), 0, screens);
      const item = first(shown);
      expect(screensOf(shown, item)).toBe(screens);
      expect(item.desktopOnly).toBeUndefined();
      expect(item.phoneFrame?.[0]).toBe(16);
      expect(item.phoneFrame?.[2]).toBe(288);
      expect(project.safeParse(shown).success).toBe(true);
    }
  });

  it('put it under what stands above it on the desktop’s page', () => {
    let doc = quoted();
    // The text now stands under the picture (at 100 on the desktop, 300 tall), over the film.
    doc = withFrame(doc, 0, [10, 450, 480, 45], 'desktop');
    const picture = doc.panels[1]?.phoneFrame ?? [0, 0, 0, 0];
    const film = doc.panels[2]?.phoneFrame ?? [0, 0, 0, 0];
    const place = phonePlace(doc, 0) ?? [0, 0, 0, 0];
    // Just under the picture: where the film is, which it may lie over.
    expect(place[1]).toBeGreaterThan(picture[1] + picture[3]);
    expect(place[1]).toBeLessThanOrEqual(film[1]);
    // With nothing above it, at the top of the canvas.
    expect(phonePlace(quoted(), 0)?.[1]).toBe(24);
  });

  it('put it in the middle of what the window shows, where that is known', () => {
    const place = phonePlace(quoted(), 0, 500) ?? [0, 0, 0, 0];
    expect(Math.abs(place[1] + place[3] / 2 - 500)).toBeLessThanOrEqual(1);
  });

  it('grow the phone’s page to hold it', () => {
    const shown = withScreens(quoted(), 0, 'all', 5000);
    expect(shown.phoneLayout?.height).toBeGreaterThan(5000);
  });

  it('leave a place it has, and take none for the desktop alone', () => {
    const doc = page();
    expect(withScreens(doc, 0, 'all').panels[0]).toEqual(doc.panels[0]);
    const desktop = withScreens(quoted(), 0, 'desktop');
    expect(first(desktop).phoneFrame).toBeUndefined();
    expect(first(desktop).desktopOnly).toBe(true);
  });
});

describe('a text’s style', () => {
  const text = (extra: object = {}): ProjectDoc => ({
    ...newProject('A Page', 1),
    panels: [{ ...newCopy(0, 0), ...extra }],
  });
  const only = (doc: ProjectDoc) => doc.panels[0] ?? newCopy(0, 0);

  it('starts as the site’s running copy', () => {
    const copy = newCopy(0, 0);
    expect(styleOf(copy)).toBe('copy');
    expect(copy.type === 'copy' && copy.leading).toBe(MEASURES.copy.leading);
    expect(copy.type === 'copy' && copy.size).toBeUndefined();
  });

  it('takes a pull quote’s measures with its style, on both canvases', () => {
    const quote = only(withStyle(text(), 0, 'quote'));
    expect(styleOf(quote)).toBe('quote');
    expect(quote).toMatchObject({ pullquote: true, ...MEASURES.quote });
    expect(project.safeParse(withStyle(text(), 0, 'quote')).success).toBe(true);
  });

  it('is the copy again, measures and all, after a pull quote', () => {
    const copy = text();
    expect(withStyle(withStyle(copy, 0, 'quote'), 0, 'copy')).toEqual(copy);
    const note = only(withStyle(withStyle(copy, 0, 'quote'), 0, 'note'));
    expect(note).toMatchObject({ note: true, leading: MEASURES.copy.leading });
    expect('pullquote' in note || 'size' in note).toBe(false);
  });

  it('keeps a text’s own measures where a pull quote is not part of it', () => {
    const sized = text({ size: 44, leading: 1.2, phoneSize: 20 });
    const note = only(withStyle(sized, 0, 'note'));
    expect(note).toMatchObject({ note: true, size: 44, leading: 1.2, phoneSize: 20 });
    expect(only(withStyle(withStyle(sized, 0, 'note'), 0, 'copy'))).toEqual(only(sized));
    // A text that is one already is left as it is: its measures may have been set by hand.
    const quote = text({ pullquote: true, size: 64 });
    expect(withStyle(quote, 0, 'quote')).toEqual(quote);
  });

  it('is one of the three, never two', () => {
    const both = only(withStyle(text({ note: true }), 0, 'quote'));
    expect('note' in both).toBe(false);
  });

  it('loses its highlights, in the wording the canvas shows', () => {
    const doc = text({
      paragraphs: ['*We turned* phones into cars.', 'Plain, and *bright*.'],
      phoneParagraphs: ['*Phones* into cars.'],
    });
    expect(highlighted(only(doc), 'desktop')).toBe(true);
    const plain = only(withoutHighlights(doc, 0, 'desktop'));
    expect(plain).toMatchObject({
      paragraphs: ['We turned phones into cars.', 'Plain, and bright.'],
      phoneParagraphs: ['*Phones* into cars.'],
    });
    expect(highlighted(plain, 'desktop')).toBe(false);
    expect(highlighted(plain, 'phone')).toBe(true);
    expect(only(withoutHighlights(doc, 0, 'phone'))).toMatchObject({
      paragraphs: ['*We turned* phones into cars.', 'Plain, and *bright*.'],
      phoneParagraphs: ['Phones into cars.'],
    });
  });
});

describe('a panel’s angle', () => {
  it('is each canvas’s own, and gone from the file when it stands straight', () => {
    let doc = withAngle(page(), 1, 12, 'desktop');
    doc = withAngle(doc, 1, 90, 'phone');
    const item = doc.panels[1] ?? newCopy(0, 0);
    expect([angleOf(item, 'desktop'), angleOf(item, 'phone')]).toEqual([12, 90]);
    expect(project.safeParse(doc).success).toBe(true);
    const straight = withAngle(doc, 1, 0, 'desktop').panels[1] ?? newCopy(0, 0);
    expect('angle' in straight).toBe(false);
    expect(angleOf(straight, 'desktop')).toBe(0);
    expect(angleOf(straight, 'phone')).toBe(90);
  });
});
