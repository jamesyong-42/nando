import { describe, expect, it } from 'vitest';
import { project } from '../../src/lib/schema.ts';
import {
  addPanel,
  duplicatePanel,
  fitHeight,
  mediaIn,
  newClip,
  newCopy,
  newFilm,
  newImage,
  newProject,
  removePanel,
  restack,
  stack,
  vimeoId,
  withField,
  withFrame,
  type ProjectDoc,
} from './document.ts';

function page(): ProjectDoc {
  let doc = newProject('A Page', 3);
  for (const item of [
    newCopy(10, 10),
    newImage('/media/projects/a-page/images/one.webp', [0, 100, 400, 300]),
    newFilm('123', [0, 500, 640, 360]),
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
    const doc: ProjectDoc = { ...page(), phoneLayout: { height: 500 } };
    const one = addPanel(doc, newImage('/media/x.webp', [0, 0, 400, 200]));
    expect(one.doc.panels[3]?.phoneFrame).toEqual([16, 24, 288, 144]);
    const two = addPanel(one.doc, newImage('/media/y.webp', [0, 0, 400, 400]));
    expect(two.doc.panels[4]?.phoneFrame).toEqual([16, 192, 288, 288]);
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
