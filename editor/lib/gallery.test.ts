import { describe, expect, it } from 'vitest';
import { home, project } from '../../src/lib/schema.ts';
import {
  addCard,
  addRow,
  moveRow,
  sheet,
  withCardFrame,
  withGalleryHeight,
  withoutCard,
  withoutRow,
  type HomeDoc,
} from './gallery.ts';

const gallery = (): HomeDoc => ({
  statement: 'Work',
  statementFrame: [0, 0, 10, 10],
  statementPhoneFrame: [0, 0, 10, 10],
  height: 1000,
  phoneHeight: 800,
  archiveTop: 900,
  rules: [500],
  featured: [
    {
      project: 'one',
      title: 'One',
      src: '/media/a.mp4',
      poster: '/media/a.webp',
      frame: [0, 0, 300, 400],
      phoneFrame: [10, 60, 200, 260],
      radius: 150,
    },
    {
      project: 'two',
      title: 'Two',
      src: '/media/b.mp4',
      poster: '/media/b.webp',
      frame: [400, 100, 300, 300],
      phoneFrame: [10, 340, 200, 200],
      radius: 0,
      desktopOnly: true,
    },
  ],
  archive: [
    { project: 'one', title: 'One', poster: '/media/a.webp', phoneFrame: [16, 600, 288, 40] },
    { project: 'two', title: 'Two', poster: '/media/b.webp', phoneFrame: [16, 648, 288, 40] },
    { project: 'one', title: 'One again', poster: '/media/a.webp', phoneFrame: [16, 696, 288, 40] },
  ],
});

describe('the gallery as a canvas', () => {
  it('shows its cards as panels the page can place', () => {
    const shown = sheet(gallery());
    expect(project.safeParse(shown).success).toBe(true);
    expect(shown.panels.map((item) => item.frame)).toEqual([
      [0, 0, 300, 400],
      [400, 100, 300, 300],
    ]);
    expect(shown.panels[1]).toMatchObject({ desktopOnly: true, phoneFrame: [10, 340, 200, 200] });
    expect(shown.height).toBe(1000);
    expect(shown.phoneLayout?.height).toBe(800);
  });

  it('places a card on either canvas, and sets either height', () => {
    const doc = gallery();
    expect(withCardFrame(doc, 1, [1.04, 2, 3, 4], 'desktop').featured[1]?.frame).toEqual([
      1, 2, 3, 4,
    ]);
    expect(withCardFrame(doc, 1, [1, 2, 3, 4], 'phone').featured[1]?.phoneFrame).toEqual([
      1, 2, 3, 4,
    ]);
    expect(withGalleryHeight(doc, 'desktop', 1200.4).height).toBe(1200);
    expect(withGalleryHeight(doc, 'phone', 900).phoneHeight).toBe(900);
    expect(doc).toEqual(gallery());
  });

  it('adds a card the site accepts, under the others on phones, and grows to hold it', () => {
    const card = { project: 'two', title: 'Two', src: '/media/c.mp4', poster: '/media/c.webp' };
    const { doc, index } = addCard(gallery(), card, [100, 1100, 300, 150]);
    expect(index).toBe(2);
    expect(home.safeParse(doc).success).toBe(true);
    expect(doc.featured[2]).toMatchObject({
      frame: [100, 1100, 300, 150],
      phoneFrame: [20, 650, 280, 480],
    });
    expect(doc.height).toBe(1310);
    expect(doc.phoneHeight).toBe(1170);
  });

  it('keeps its last card', () => {
    const one = withoutCard(gallery(), 0);
    expect(one.featured.map((card) => card.project)).toEqual(['two']);
    expect(withoutCard(one, 0)).toBe(one);
  });
});

describe('the archive', () => {
  const titles = (doc: HomeDoc) => doc.archive.map((row) => row.title);
  const places = (doc: HomeDoc) => doc.archive.map((row) => row.phoneFrame[1]);

  it('adds a row under the last', () => {
    const doc = addRow(gallery(), { project: 'two', title: 'New', poster: '/media/b.webp' });
    expect(home.safeParse(doc).success).toBe(true);
    expect(doc.archive[3]?.phoneFrame).toEqual([16, 744, 288, 40]);
    expect(doc.phoneHeight).toBe(824);
  });

  it('moves a row, and the places on phones stay where they are', () => {
    const doc = moveRow(gallery(), 2, -1);
    expect(titles(doc)).toEqual(['One', 'One again', 'Two']);
    expect(places(doc)).toEqual([600, 648, 696]);
    expect(moveRow(gallery(), 0, -1)).toEqual(gallery());
  });

  it('takes a row out, and the rows under it move up', () => {
    const doc = withoutRow(gallery(), 0);
    expect(titles(doc)).toEqual(['Two', 'One again']);
    expect(places(doc)).toEqual([600, 648]);
  });
});
