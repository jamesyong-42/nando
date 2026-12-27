import { describe, expect, it } from 'vitest';
import { home, project } from '../../src/lib/schema.ts';
import { newProject } from './document.ts';
import {
  addCard,
  addRow,
  faceIn,
  faceOf,
  moveRow,
  sheet,
  stand,
  standing,
  withCardFrame,
  withGalleryHeight,
  withoutCard,
  withoutRow,
  type HomeDoc,
  type Standing,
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
      phoneFrame: [20, 430, 280, 480],
    });
    // The list and the page's end were 500 and 600 under the lowest card, and still are.
    expect([doc.archiveTop, doc.height]).toEqual([1750, 1850]);
    // On phones too the list makes room: it was 280 under the card a phone shows.
    expect(doc.archive.map((row) => row.phoneFrame[1])).toEqual([1190, 1238, 1286]);
    expect(doc.phoneHeight).toBe(1390);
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
    expect(doc.archive[3]?.phoneFrame).toEqual([20, 766, 280, 38]);
    expect(doc.phoneHeight).toBe(868);
    expect(doc.height).toBe(1080);
    // As tall as its title needs on a phone.
    const long = { project: 'two', title: 'KIDS HAPPY, MOMS DON’T WORRY', poster: '/media/b.webp' };
    expect(addRow(gallery(), long).archive[3]?.phoneFrame[3]).toBe(3 * 38);
  });

  it('moves a row, and the places on phones stay where they are', () => {
    const doc = moveRow(gallery(), 2, -1);
    expect(titles(doc)).toEqual(['One', 'One again', 'Two']);
    expect(places(doc)).toEqual([600, 648, 696]);
    expect(moveRow(gallery(), 0, -1)).toEqual(gallery());
    // A taller one pushes what comes under it down, and no further.
    const tall = gallery();
    if (tall.archive[2]) tall.archive[2].phoneFrame = [20, 696, 280, 76];
    const up = moveRow(tall, 2, -1);
    expect(up.archive.map((row) => row.phoneFrame)).toEqual([
      [16, 600, 288, 40],
      [20, 648, 280, 76],
      [16, 732, 288, 40],
    ]);
  });

  it('takes a row out, and the rows under it move up', () => {
    const doc = withoutRow(gallery(), 0);
    expect(titles(doc)).toEqual(['Two', 'One again']);
    expect(places(doc)).toEqual([600, 648]);
  });
});

describe('where a project stands', () => {
  const card = (name: string, x: number, y: number, phoneY: number, more = {}) => ({
    project: name,
    title: name,
    src: `/media/${name}.mp4`,
    poster: `/media/${name}.webp`,
    frame: [x, y, 300, 500] as [number, number, number, number],
    phoneFrame: [20, phoneY, 280, 480] as [number, number, number, number],
    motion: { y: -y },
    radius: 5,
    ...more,
  });
  const site = (): HomeDoc => ({
    ...gallery(),
    height: 3000,
    archiveTop: 2700,
    phoneHeight: 3000,
    featured: [
      card('a', 26, 0, 60),
      card('b', 700, 400, 650),
      card('c', 360, 900, 1240, { hoverTitle: true }),
      card('d', 26, 1500, 1830),
    ],
    archive: [
      { project: 'e', title: 'E', poster: '/media/e.webp', phoneFrame: [20, 2500, 280, 76] },
      { project: 'f', title: 'F', poster: '/media/f.webp', phoneFrame: [20, 2606, 280, 38] },
    ],
  });
  const put = (doc: HomeDoc, slug: string, to: Standing) =>
    stand(doc, { slug, title: `The ${slug}` }, to);
  /** The places themselves, whoever stands in them. */
  const places = (doc: HomeDoc) => ({
    desk: doc.featured.map((one) => JSON.stringify([one.frame, one.motion])).sort(),
    phone: doc.featured.map((one) => one.phoneFrame[1]).sort((a, b) => a - b),
    rest: [doc.archiveTop, doc.height, doc.phoneHeight],
    rows: doc.archive.map((row) => row.phoneFrame).sort((a, b) => a[1] - b[1]),
  });

  it('is said by the gallery', () => {
    const doc = site();
    expect(['a', 'e', 'z'].map((slug) => standing(doc, slug))).toEqual(['card', 'list', 'index']);
    expect(standing(put(doc, 'z', 'off'), 'z')).toBe('off');
    expect(put(doc, 'a', 'card')).toBe(doc);
  });

  it('leaves no hole: the lowest place is given up, and the page ends that much sooner', () => {
    const doc = put(site(), 'b', 'off');
    expect(home.safeParse(doc).success).toBe(true);
    expect(doc.off).toEqual(['b']);
    expect(doc.featured.map((one) => [one.project, one.frame[1], one.phoneFrame[1]])).toEqual([
      ['a', 0, 60],
      ['c', 900, 650],
      ['d', 400, 1240],
    ]);
    // The travel belongs to the place, everything else to the card.
    expect(doc.featured[2]?.motion).toEqual({ y: -400 });
    expect(doc.featured[1]?.hoverTitle).toBe(true);
    expect([doc.archiveTop, doc.height, doc.phoneHeight]).toEqual([2100, 2400, 2410]);
    expect(doc.archive.map((row) => row.phoneFrame[1])).toEqual([1910, 2016]);
  });

  it('comes back to the gallery as it was, whatever the order', () => {
    const orders = [
      ['a', 'b', 'e'],
      ['b', 'e', 'a'],
      ['e', 'a', 'b'],
      ['b', 'a', 'e'],
    ];
    for (const away of orders) {
      for (const back of orders) {
        let doc = site();
        for (const slug of away) doc = put(doc, slug, 'off');
        expect(home.safeParse(doc).success).toBe(true);
        for (const slug of back) doc = put(doc, slug, slug === 'e' ? 'list' : 'card');
        expect(home.safeParse(doc).success).toBe(true);
        expect(doc.off).toBeUndefined();
        expect(doc.aside).toBeUndefined();
        const { rows, ...others } = places(doc);
        const { rows: before, ...start } = places(site());
        expect(others).toEqual(start);
        expect(rows).toHaveLength(before.length);
      }
    }
  });

  it('moves a card into the list and back, with what it was', () => {
    const listed = put(site(), 'c', 'list');
    expect(home.safeParse(listed).success).toBe(true);
    expect(standing(listed, 'c')).toBe('list');
    expect(listed.archive[2]).toMatchObject({
      project: 'c',
      title: 'THE C',
      poster: '/media/c.webp',
      src: '/media/c.mp4',
    });
    const back = put(listed, 'c', 'card');
    expect(places(back)).toEqual(places(site()));
    expect(back.featured.find((one) => one.project === 'c')).toMatchObject({ hoverTitle: true });
    // Its row is kept in turn, as it was named.
    expect(put(back, 'c', 'list').archive[2]?.title).toBe('THE C');
  });

  it('makes a card of a row, without a video where there is none, and room for it', () => {
    const doc = put(site(), 'e', 'card');
    expect(home.safeParse(doc).success).toBe(true);
    const made = doc.featured[4];
    expect(made).toMatchObject({ project: 'e', title: 'The e', poster: '/media/e.webp' });
    expect(made).not.toHaveProperty('src');
    for (const other of doc.featured.slice(0, 4)) {
      const [x, y, w, h] = other.frame;
      const [left = 0, top = 0] = made?.frame ?? [];
      expect(left < x + w && x < left + 300 && top < y + h && y < top + 514).toBe(false);
    }
    expect(doc.archive.map((row) => row.project)).toEqual(['f']);
    expect(project.safeParse(sheet(doc)).success).toBe(true);
  });

  it('takes all the cards of a project, and gives them all back', () => {
    const doc = site();
    doc.featured.push(card('a', 360, 2100, 2420, { src: '/media/other.mp4' }));
    const off = put(doc, 'a', 'off');
    expect(off.featured.map((one) => one.project)).toEqual(['b', 'c', 'd']);
    expect(places(put(off, 'a', 'card')).desk).toEqual(places(doc).desk);
  });

  it('is refused where it cannot be', () => {
    expect(() => put(site(), 'z', 'card')).toThrow('no picture');
    let doc = site();
    for (const slug of ['a', 'b', 'c']) doc = put(doc, slug, 'index');
    expect(() => put(doc, 'd', 'off')).toThrow('last card');
  });

  it('knows what to show a project by', () => {
    expect(faceIn(site(), 'e')).toEqual({ poster: '/media/e.webp' });
    expect(faceIn(put(site(), 'a', 'off'), 'a')).toEqual({
      poster: '/media/a.webp',
      src: '/media/a.mp4',
    });
    expect(faceOf(newProject('A Page', 1))).toBeUndefined();
    const place = { frame: [0, 0, 10, 10] as [number, number, number, number], layer: 1 };
    const doc = {
      ...newProject('A Page', 1),
      panels: [
        { type: 'image' as const, src: '/media/drawing.svg', alt: '', ...place },
        { type: 'image' as const, src: '/media/one.webp', alt: '', ...place },
      ],
    };
    expect(faceOf(doc)).toEqual({ poster: '/media/one.webp' });
    const loop = {
      type: 'clip' as const,
      src: '/media/l.mp4',
      poster: '/media/l.webp',
      label: '',
      loop: true,
      autoplay: true,
      muted: true,
      ...place,
    };
    expect(faceOf({ ...doc, panels: [...doc.panels, loop] })).toEqual({
      poster: '/media/l.webp',
      src: '/media/l.mp4',
    });
  });
});
