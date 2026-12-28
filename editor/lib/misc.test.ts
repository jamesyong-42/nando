import { describe, expect, it } from 'vitest';
import { splitEmphasis } from '../../src/lib/rich-text.ts';
import { pagesIn } from './changes.ts';
import { History } from './history.ts';
import { tidyParagraphs, toMarkup } from './markup.ts';
import { fileName, kindOf, mediaPath, nextName, slugFrom, slugOk, smallPath } from './names.ts';

describe('names', () => {
  it('makes an address from a title', () => {
    expect(slugFrom('Find Your Wonderful')).toBe('find-your-wonderful');
    expect(slugFrom('  Crème brûlée & Co. ')).toBe('creme-brulee-co');
  });

  it('refuses addresses the site or the host could not serve', () => {
    expect(slugOk('moonments')).toBe(true);
    expect(slugOk('lor_awakeningsenses')).toBe(true);
    for (const bad of [
      '',
      'home',
      'contact',
      'side-works',
      '12',
      'Has-Capitals',
      'a/b',
      '../x',
      'a b',
      '-x',
    ]) {
      expect(slugOk(bad), bad).toBe(false);
    }
  });

  it('files media under names a URL needs no escaping for', () => {
    expect(fileName('My Photo (final).JPEG', 'image')).toBe('my-photo-final.jpg');
    expect(fileName('../../etc/passwd.png', 'image')).toBe('passwd.png');
    expect(fileName('clip.mov', 'clip')).toBeUndefined();
    expect(fileName('script.js', 'image')).toBeUndefined();
    expect(fileName('.png', 'poster')).toBe('poster.png');
    expect(mediaPath('moonments', 'clip', 'a.mp4')).toBe(
      '/media/projects/moonments/videos/clips/a.mp4',
    );
    expect(kindOf('A.PNG')).toBe('image');
    expect(kindOf('a.mp4')).toBe('clip');
    expect(kindOf('a.pdf')).toBeUndefined();
  });

  it('numbers a name that is taken, and names the small rendition', () => {
    expect(nextName('a.png')).toBe('a-2.png');
    expect(nextName('a-2.png')).toBe('a-3.png');
    expect(smallPath('/media/a/b.png', 720)).toBe('/media/a/b-720w.webp');
  });
});

describe('text', () => {
  it('writes highlights as the site reads them', () => {
    const runs = [
      { text: 'A story of ', emphasis: false },
      { text: 'friendship ', emphasis: true },
      { text: 'and hope', emphasis: true },
      { text: '.', emphasis: false },
    ];
    const markup = toMarkup(runs);
    expect(markup).toBe('A story of *friendship and hope*.');
    expect(splitEmphasis(markup)).toEqual([
      { text: 'A story of ', emphasis: false },
      { text: 'friendship and hope', emphasis: true },
      { text: '.', emphasis: false },
    ]);
  });

  it('keeps the spaces at a highlight’s ends outside its marks, and drops stray marks', () => {
    expect(
      toMarkup([
        { text: ' bold ', emphasis: true },
        { text: 'plain*', emphasis: false },
      ]),
    ).toBe(' *bold* plain');
    expect(toMarkup([{ text: '   ', emphasis: true }])).toBe('   ');
  });

  it('tidies what was typed', () => {
    expect(tidyParagraphs(['\n  ', 'One  \nTwo ', '', 'Three', '  \n'])).toEqual([
      'One\nTwo',
      'Three',
    ]);
  });
});

describe('the steps back', () => {
  it('goes back and forward', () => {
    const steps = new History('a');
    steps.push('b');
    steps.push('c');
    expect(steps.undo()).toBe('b');
    expect(steps.undo()).toBe('a');
    expect(steps.undo()).toBeUndefined();
    expect(steps.redo()).toBe('b');
    steps.push('d');
    expect(steps.canRedo).toBe(false);
    expect(steps.present).toBe('d');
  });

  it('counts a run of one kind of change as one step', () => {
    const steps = new History(0);
    steps.push(1, 'nudge', 1000);
    steps.push(2, 'nudge', 1200);
    steps.push(3, 'nudge', 1400);
    expect(steps.undo()).toBe(0);
    steps.push(1, 'nudge', 5000);
    steps.push(2, 'nudge', 9000);
    steps.push(3, 'size', 9100);
    expect(steps.undo()).toBe(2);
    expect(steps.undo()).toBe(1);
    expect(steps.undo()).toBe(0);
  });
});

describe('changed files', () => {
  it('are told by page', () => {
    expect(
      pagesIn([
        { path: 'src/content/projects/moonments.json' },
        { path: 'public/media/projects/moonments/images/a.webp' },
        { path: 'public/media/projects/bmwf06/posters/b.webp' },
        { path: 'src/data/home.json' },
        { path: 'src/data/images.json' },
        { path: 'src/data/effects.json' },
        { path: 'src/data/colours.json' },
      ]),
    ).toEqual(['background', 'bmwf06', 'effects', 'home', 'moonments']);
  });
});
