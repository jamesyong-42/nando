import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import * as schema from '../../src/lib/schema.ts';
import { comment, heading, picture } from './comment-fixture.ts';
import { comment as shape } from './comment-schema.ts';
import {
  fileOf,
  keysOf,
  pageFiles,
  pageKind,
  saysOf,
  slugOf,
  SOURCES,
  templateOf,
  valueAt,
} from './comment-source.ts';
import { classesOf, commentText, filesOf, listLine, type Known } from './comment-text.ts';

const known: Known = {
  files: {
    'src/content/projects/one.json': {
      title: 'One',
      panels: [
        { type: 'image', src: '/media/projects/one/images/a.webp', frame: [50, 100, 200, 150] },
      ],
    },
  },
  classes: {
    artwork: {
      markup: ['src/components/Artwork.astro:24'],
      styles: ['src/styles/components/media.css:5'],
      scripts: [],
    },
  },
  commit: 'abc1234 a change',
};

describe('where a page’s parts are said', () => {
  it('knows the kinds of page by their address', () => {
    expect(pageKind('/')).toBe('opening');
    expect(pageKind('/home/')).toBe('gallery');
    expect(pageKind('/contact/')).toBe('contact');
    expect(pageKind('/side-works/')).toBe('works');
    expect(slugOf('/side-works/')).toBeUndefined();
    expect(pageKind('/moonments/')).toBe('case');
    expect(slugOf('/moonments/')).toBe('moonments');
    expect(slugOf('/home/')).toBeUndefined();
  });

  it('names the files a page is drawn from, and its template', () => {
    expect(pageFiles('/moonments/')).toEqual(['src/content/projects/moonments.json']);
    expect(pageFiles('/')).toEqual(['src/data/identity.json', 'src/data/home.json']);
    expect(fileOf('home', '/home/')).toBe('src/data/home.json');
    expect(fileOf('project', '/home/')).toBeUndefined();
    expect(templateOf('/moonments/')).toBe('src/pages/[slug].astro');
  });

  it('says a part and its key, per layout', () => {
    expect(saysOf({ rule: 'panel', index: 4 })).toBe('panel 5');
    expect(keysOf({ rule: 'panel', index: 4 }, 'desktop')).toEqual(['panels[4]']);
    expect(keysOf({ rule: 'phone rule', index: 1 }, 'phone')).toEqual(['phoneLayout.rules[1]']);
    expect(keysOf({ rule: 'title' }, 'phone')).toEqual(['title']);
    expect(keysOf({ rule: 'nothing' }, 'desktop')).toEqual([]);
  });

  it('reads a value by its key', () => {
    const value = { phoneLayout: { rules: [[1, 2, 3]] }, panels: [{ type: 'copy' }] };
    expect(valueAt(value, 'phoneLayout.rules[0]')).toEqual([1, 2, 3]);
    expect(valueAt(value, 'panels[0].type')).toBe('copy');
    expect(valueAt(value, 'panels[3].type')).toBeUndefined();
  });

  // The rules speak of the data model and of the pages' markup by name: a name that is
  // changed there has to be changed here, or comments point at nothing.
  it('keeps every key to a name the data model has', () => {
    const shapes = {
      project: schema.project.shape,
      home: schema.home.shape,
      identity: schema.identity.shape,
      contact: schema.contact.shape,
      works: schema.works.shape,
    };
    for (const rule of SOURCES) {
      for (const space of ['desktop', 'phone'] as const) {
        for (const key of rule.keys(0, space)) {
          const first = key.split(/[.[]/)[0] ?? '';
          expect(Object.keys(shapes[rule.file]), `${rule.name}: ${key}`).toContain(first);
        }
      }
    }
  });

  it('keeps every selector to a class the pages’ markup has', () => {
    const folder = (name: string): string[] =>
      readdirSync(name, { withFileTypes: true }).flatMap((entry) =>
        entry.isDirectory()
          ? folder(path.join(name, entry.name))
          : entry.name.endsWith('.astro')
            ? [readFileSync(path.join(name, entry.name), 'utf8')]
            : [],
      );
    const markup = folder('src').join('\n');
    for (const rule of SOURCES) {
      for (const [, name] of `${rule.closest} ${rule.among ?? ''}`.matchAll(/\.([\w-]+)/g)) {
        expect(markup, `${rule.name}: .${name}`).toContain(name);
      }
    }
  });
});

describe('a comment on a card of the dealt gallery', () => {
  it('names the card’s own content, and the place it stood in', () => {
    const card = {
      ...comment,
      frame: { ...comment.frame, path: '/home/', query: '?deal=12' },
      marks: [
        {
          kind: 'element' as const,
          id: 'a',
          text: 'Larger.',
          element: { ...picture, source: { rule: 'card', index: 3, place: 0 } },
        },
      ],
    };
    const text = commentText(card, known);
    expect(text).toContain('`src/data/home.json` → `featured[3]`');
    expect(text).toContain('in the place of `featured[0]`');
    expect(text).toContain('Open `/home/?deal=12`');
  });
});

describe('a comment as text', () => {
  const text = commentText(comment, known);

  it('says which comment, page, frame and state of the site', () => {
    expect(text).toContain('# Comment 4 on “One — Nando Correa” (/one/)');
    expect(text).toContain('- Status: open');
    expect(text).toContain(
      'drawn by `src/pages/[slug].astro` from `src/content/projects/one.json`',
    );
    expect(text).toContain(
      'Window: 1000 × 800 px at 2 device pixels to one, scrolled to 500 px of 4000 (13%)',
    );
    expect(text).toContain('2.0000 px to a unit');
    expect(text).toContain('The site was at: abc1234 a change');
  });

  it('says of a picked element where it is: on the page, in the content, in the code', () => {
    expect(text).toContain('### 1. On the picture in panel 1');
    expect(text).toContain('> Make it larger.');
    expect(text).toContain('- Content: `src/content/projects/one.json` → `panels[0]`');
    expect(text).toContain('`panels[0]` now says: `{"type":"image"');
    expect(text).toContain(
      '- Box: [100, 200, 400, 300] px, [50, 100, 200, 150] units (the part that shows',
    );
    expect(text).toContain(
      '`.artwork`: markup src/components/Artwork.astro:24; styles src/styles/components/media.css:5',
    );
  });

  it('says an element once, and afterwards that it is the same', () => {
    expect(text).toContain('### 2. A note at [300, 350] px');
    expect(text).toContain('It lies on the picture in panel 1, 50% across, 50% down it:');
    expect(text).toContain('the same as in mark 1');
    expect(text.match(/`panels\[0\]` now says/g)).toHaveLength(1);
  });

  it('says where an arrow starts and points, and how far it goes', () => {
    expect(text).toContain('### 3. An arrow from [300, 400] to [200, 100] px');
    expect(text).toContain('It goes 100 px left and 300 px up (50 and 150 units).');
    expect(text).toContain('It points at [200, 100] px, on the heading, 30% across, 50% down it:');
    expect(text).toContain('- Content: `src/content/projects/one.json` → `title`, `titleBreaks`');
  });

  it('says what an arrow means that stops short of it', () => {
    const short = {
      ...comment,
      marks: comment.marks.map((mark) =>
        mark.kind === 'arrow'
          ? { ...mark, toOver: mark.fromOver, aims: { by: 8, over: heading } }
          : mark,
      ),
    };
    const said = commentText(short, known);
    expect(said).toContain('**It means the heading**: its head stops 8 px short of it');
    // What it means is said with its place in the content, as any element is.
    expect(said).toContain('- Content: `src/content/projects/one.json` → `title`, `titleBreaks`');
    expect(said).not.toContain('Both ends are on the same element');
    expect(shape.safeParse(short).success).toBe(true);
  });

  it('says of a point where nothing shows that it is on bare ground', () => {
    const bare = {
      ...comment,
      marks: comment.marks.map((mark) =>
        mark.kind === 'note' && mark.over
          ? { ...mark, over: { ...mark.over, ground: true } }
          : mark,
      ),
    };
    expect(commentText(bare, known)).toContain(
      'It lies on the bare ground of the picture in panel 1, 50% across, 50% down it:',
    );
    expect(shape.safeParse(bare).success).toBe(true);
  });

  it('says what a box holds and what a drawing is', () => {
    expect(text).toContain(
      '### 4. A box drawn at [80, 180, 440, 340] px, [40, 340, 220, 170] units',
    );
    expect(text).toContain('_Nothing was written with this mark._');
    expect(text).toContain(
      'the picture in panel 1 (`panels[0]` in `src/content/projects/one.json`)',
    );
    expect(text).toContain('### 5. A drawing by hand: a closed loop, within [10, 10, 50, 50] px');
  });

  it('says the frame, and how to see it again', () => {
    expect(text).toContain('- panel 1, a picture (`panels[0]`): box [100, 200, 400, 300] px');
    expect(text).toContain('The pointer was at [300, 300] px, over the picture in panel 1');
    expect(text).toContain('wash (running, webgpu)');
    expect(text).toContain('Open `/one/` in a window 1000 × 800 px and scroll to 500 px.');
    expect(text).toContain('`pnpm comments done 4 "…"`');
    expect(text).toContain('`pnpm comments say 4 "…"`');
  });

  it('says what it wants looked up', () => {
    expect(filesOf(comment)).toEqual(['src/content/projects/one.json']);
    expect(classesOf(comment)).toEqual(expect.arrayContaining(['artwork', 'panel-image']));
    expect(listLine(comment, 'Make it larger.')).toBe(
      '4. [open] /one/ — Make it larger. (5 marks)',
    );
    const answered = {
      ...comment,
      thread: [
        {
          by: 'agent' as const,
          at: '2026-12-22T20:00:00.000Z',
          text: 'Done.',
          does: 'done' as const,
        },
        {
          by: 'person' as const,
          at: '2026-12-22T21:00:00.000Z',
          text: 'Not yet.',
          does: 'reopened' as const,
        },
      ],
    };
    expect(listLine(answered, 'Make it larger.')).toBe(
      '4. [open] /one/ — Make it larger. (5 marks, 2 messages, opened again)',
    );
    expect(commentText(comment, known)).not.toContain('## The thread');
    expect(commentText(answered, known)).toContain('## The thread');
  });
});
