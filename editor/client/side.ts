/**
 * The editor's sidebar: the pages, what can be added, and the properties of whatever is
 * selected. It keeps nothing of its own: every field reads the document and changes it
 * through the editor (app.ts).
 */
import {
  heightOf,
  phoneCanvas,
  placeable,
  withField,
  withKey,
  withFrame,
  withHeight,
  frameOf,
  type PanelDoc,
  type ProjectDoc,
} from '../lib/document.ts';
import { api, Failed, type Status } from './api.ts';
import type { App } from './app.ts';
import { h } from './dom.ts';
import { pagesIn } from '../lib/changes.ts';

const TYPES: Record<PanelDoc['type'], string> = {
  copy: 'Text',
  image: 'Picture',
  clip: 'Clip',
  film: 'Film',
  slides: 'Slideshow',
  sequence: 'Sequence',
};

const FIXED = [
  { path: '/', title: 'Opening' },
  { path: '/home/', title: 'Gallery' },
  { path: '/contact/', title: 'Contact' },
] as const;

const lines = (text: string) =>
  text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

function pick(accept: string, multiple: boolean, then: (files: File[]) => void) {
  const input = h('input', { type: 'file', accept, multiple });
  input.addEventListener('change', () => then([...(input.files ?? [])]));
  input.click();
}

const PICTURES = 'image/jpeg,image/png,image/webp,image/avif,image/gif,image/svg+xml';
const CLIPS = 'video/mp4,video/webm';

export function createSide(app: App) {
  /** What brings each field up to date with the document; rebuilt with the fields. */
  let syncs: (() => void)[] = [];
  /** What the fields were last built for: rebuilt only when that changes. */
  let built = '';
  let pagesOpen = false;

  const title = h('span', { class: 'page-name' });
  const saved = h('span', { class: 'saved', textContent: 'Saved' });
  const undo = h('button', {
    class: 'icon',
    title: 'Undo (⌘Z)',
    textContent: '↶',
    on: { click: () => app.undo() },
  });
  const redo = h('button', {
    class: 'icon',
    title: 'Redo (⇧⌘Z)',
    textContent: '↷',
    on: { click: () => app.redo() },
  });
  const pagesButton = h(
    'button',
    {
      class: 'pages-button',
      title: 'All pages',
      on: {
        click: () => {
          pagesOpen = !pagesOpen;
          render();
        },
      },
    },
    [title, h('span', { class: 'caret', textContent: '▾' })],
  );
  const pages = h('div', { class: 'pages' });
  const spaces = h('div', { class: 'segmented' });
  const add = h('div', { class: 'add' });
  const inspector = h('div', { class: 'inspector' });
  const publishButton = h('button', {
    class: 'primary',
    textContent: 'Publish…',
    on: { click: () => void openPublish() },
  });
  const previewButton = h('button', {
    class: 'ghost',
    title: 'See the page as visitors do (⌘E)',
    textContent: 'Preview',
    on: { click: () => app.preview() },
  });

  const element = h('aside', { class: 'side' }, [
    h('header', { class: 'top' }, [pagesButton, h('div', { class: 'steps' }, [undo, redo])]),
    pages,
    h('div', { class: 'bar' }, [spaces, saved]),
    add,
    inspector,
    h('footer', { class: 'foot' }, [previewButton, publishButton]),
  ]);

  // Fields. Each reads the document when it is shown, and again whenever that changes,
  // unless it is the one being typed into.
  function row(label: string, control: HTMLElement, hint?: string) {
    return h('label', { class: 'field' }, [
      h('span', { class: 'label', textContent: label }),
      control,
      hint ? h('span', { class: 'hint', textContent: hint }) : null,
    ]);
  }

  function number(
    label: string,
    get: () => number | undefined,
    set: (value: number | undefined) => void,
    options: { step?: number; optional?: boolean; min?: number } = {},
  ) {
    const input = h('input', { type: 'number', step: String(options.step ?? 1) });
    if (options.min !== undefined) input.min = String(options.min);
    const show = () => {
      const value = get();
      if (document.activeElement !== input) input.value = value === undefined ? '' : String(value);
    };
    input.addEventListener('input', () => {
      if (input.value === '') {
        if (options.optional) set(undefined);
        return;
      }
      const value = Number(input.value);
      if (Number.isFinite(value) && (options.min === undefined || value >= options.min)) set(value);
    });
    input.addEventListener('blur', show);
    syncs.push(show);
    return row(label, input);
  }

  function text(label: string, get: () => string, set: (value: string) => void, hint?: string) {
    const input = h('input', { type: 'text' });
    const show = () => {
      if (document.activeElement !== input) input.value = get();
    };
    input.addEventListener('input', () => set(input.value));
    syncs.push(show);
    return row(label, input, hint);
  }

  function area(label: string, get: () => string, set: (value: string) => void, hint?: string) {
    const input = h('textarea', { rows: 3 });
    const show = () => {
      if (document.activeElement !== input) input.value = get();
      input.rows = Math.min(10, Math.max(2, input.value.split('\n').length));
    };
    input.addEventListener('input', () => set(input.value));
    syncs.push(show);
    return row(label, input, hint);
  }

  function check(label: string, get: () => boolean, set: (value: boolean) => void) {
    const input = h('input', { type: 'checkbox' });
    input.addEventListener('change', () => set(input.checked));
    syncs.push(() => (input.checked = get()));
    return h('label', { class: 'check' }, [input, h('span', { textContent: label })]);
  }

  function choice<T extends string>(
    label: string,
    options: readonly (readonly [T, string])[],
    get: () => T,
    set: (value: T) => void,
  ) {
    const input = h(
      'select',
      {},
      options.map(([value, name]) => h('option', { value, textContent: name })),
    );
    input.addEventListener('change', () => set(input.value as T));
    syncs.push(() => (input.value = get()));
    return row(label, input);
  }

  /** A line that says how things stand, and says it again whenever they change. */
  function source(say: () => string) {
    const line = h('p', { class: 'hint' });
    syncs.push(() => (line.textContent = say()));
    return line;
  }

  /** A list that is drawn again whenever the document changes. */
  function listing(rows: () => HTMLElement[]) {
    const list = h('div', { class: 'listing' });
    syncs.push(() => list.replaceChildren(...rows()));
    return list;
  }

  const button = (label: string, click: () => void, hint?: string) =>
    h('button', { class: 'ghost', textContent: label, title: hint ?? '', on: { click } });

  const group = (heading: string, children: readonly (HTMLElement | null | false)[]) =>
    h('section', { class: 'group' }, [h('h3', { textContent: heading }), ...children]);

  function panelFields(index: number): HTMLElement[] {
    const item = () => app.doc?.panels[index];
    const first = item();
    const doc = app.doc;
    if (!first || !doc) return [];
    const set = (key: string, value: unknown) => {
      if (app.doc)
        app.change(withField(app.doc, index, key, value), { key: `panel:${index}:${key}` });
    };
    const value = (key: string): unknown => (item() as Record<string, unknown> | undefined)?.[key];
    const words = (key: string) => {
      const held = value(key);
      return typeof held === 'string' ? held : '';
    };
    const amount = (key: string) => {
      const held = value(key);
      return typeof held === 'number' ? held : undefined;
    };
    const set_ = (key: string) => value(key) === true;
    const flag = (label: string, key: string, fallback = false) =>
      check(
        label,
        () => (value(key) === undefined ? fallback : set_(key)),
        (value) => set(key, value),
      );
    const frame = (at: 0 | 1 | 2 | 3, label: string) =>
      number(
        label,
        () => {
          const current = item();
          return current ? frameOf(current, app.space)?.[at] : undefined;
        },
        (value) => {
          const current = item();
          const box = current ? frameOf(current, app.space) : undefined;
          if (!app.doc || !box || value === undefined) return;
          const next: [number, number, number, number] = [...box];
          next[at] = at >= 2 ? Math.max(8, value) : value;
          app.change(withFrame(app.doc, index, next, app.space), { key: `panel:${index}:frame` });
        },
      );

    const sections: HTMLElement[] = [
      h('div', { class: 'heading' }, [
        h('h2', { textContent: TYPES[first.type] }),
        h('div', { class: 'actions' }, [
          button('Duplicate', () => app.duplicate(index), '⌘D'),
          button('Delete', () => app.remove(index), '⌫'),
        ]),
      ]),
    ];

    if (first.type === 'copy') {
      sections.push(
        group('Text', [
          button(
            'Edit the text',
            () => app.editText(index),
            'Double-click the text, or press Enter',
          ),
          h('p', { class: 'hint', textContent: 'Select words and press ⌘I to highlight them.' }),
          h('div', { class: 'grid' }, [
            number(
              'Size',
              () => amount('size') ?? 30,
              (value) => set('size', value),
              { min: 4 },
            ),
            number(
              'Line height',
              () => amount('leading') ?? 1.08,
              (value) => set('leading', value),
              {
                step: 0.01,
                min: 0.5,
              },
            ),
          ]),
          choice(
            'Align',
            [
              ['left', 'Left'],
              ['center', 'Centre'],
              ['right', 'Right'],
            ],
            () => {
              const held = words('align');
              return held === 'center' || held === 'right' ? held : 'left';
            },
            (value) => set('align', value === 'left' ? undefined : value),
          ),
          check(
            'Pull quote (large, in capitals and yellow)',
            () => set_('pullquote'),
            (value) => set('pullquote', value || undefined),
          ),
        ]),
      );
    } else if (first.type === 'image') {
      sections.push(
        group('Picture', [
          area(
            'Description',
            () => words('alt'),
            (value) => set('alt', value),
            'What the picture shows, for people who cannot see it.',
          ),
          button('Replace the picture…', () =>
            pick(PICTURES, false, ([file]) => file && void app.replaceMedia(index, file)),
          ),
          number(
            'Zoom',
            () => app.zoom(index),
            (value) => value && app.setZoom(index, value),
            { step: 0.05, min: 1 },
          ),
          button(
            'Move the picture in its frame',
            () => app.cropPicture(index),
            'Or double-click the picture, then drag it',
          ),
        ]),
      );
    } else if (first.type === 'clip') {
      sections.push(
        group('Clip', [
          text(
            'Name',
            () => words('label'),
            (value) => set('label', value),
          ),
          flag('Plays by itself', 'autoplay'),
          flag('Loops', 'loop'),
          flag('Silent', 'muted'),
          button('Replace the clip…', () =>
            pick(CLIPS, false, ([file]) => file && void app.replaceMedia(index, file)),
          ),
          button('Replace its poster…', () =>
            pick(PICTURES, false, ([file]) => file && void app.replacePoster(index, file)),
          ),
          button('Make it a film', () => void app.convert(index), 'With controls and sound'),
        ]),
      );
    } else if (first.type === 'film') {
      sections.push(
        group('Film', [
          source(() =>
            app.hasFilmFile(index)
              ? `Plays from its own file: ${words('src').split('/').pop() ?? ''}`
              : words('vimeo')
                ? 'Plays from Vimeo. Give it its video file and it plays from the site instead.'
                : 'Its video file is missing.',
          ),
          button('Upload its video file…', () =>
            pick(CLIPS, false, ([file]) => file && void app.uploadFilm(index, file)),
          ),
          text(
            'Vimeo number',
            () => words('vimeo'),
            (value) => {
              if (/^\d+$/.test(value)) set('vimeo', value);
              // A film with a file of its own needs no Vimeo number.
              else if (value === '' && words('src')) set('vimeo', undefined);
            },
            'Only for a film without a file of its own.',
          ),
          text(
            'Name',
            () => words('label'),
            (value) => set('label', value),
          ),
          flag('Plays by itself', 'autoplay'),
          flag('Loops', 'loop'),
          button('Choose its poster…', () =>
            pick(PICTURES, false, ([file]) => file && void app.replacePoster(index, file)),
          ),
          button(
            'Make it a clip',
            () => void app.convert(index),
            'A silent loop, without controls',
          ),
        ]),
      );
    } else {
      sections.push(
        group(TYPES[first.type], [
          text(
            'Name',
            () => words('label'),
            (value) => set('label', value),
          ),
          first.type === 'slides' &&
            number(
              'Seconds a picture',
              () => amount('interval'),
              (value) => value && set('interval', value),
              {
                step: 0.1,
                min: 0.1,
              },
            ),
          first.type === 'slides' &&
            listing(() => {
              const images = value('images');
              const list = Array.isArray(images) ? images.map(String) : [];
              const put = (next: string[]) => set('images', next);
              return list.map((image, at) =>
                h('div', { class: 'page-row' }, [
                  h('span', { class: 'page-link', textContent: image.split('/').pop() ?? image }),
                  h('button', {
                    class: 'icon',
                    title: 'Earlier',
                    textContent: '↑',
                    disabled: at === 0,
                    on: {
                      click: () =>
                        put(
                          list.map((entry, i) =>
                            i === at - 1 ? image : i === at ? (list[at - 1] ?? entry) : entry,
                          ),
                        ),
                    },
                  }),
                  h('button', {
                    class: 'icon',
                    title: 'Later',
                    textContent: '↓',
                    disabled: at === list.length - 1,
                    on: {
                      click: () =>
                        put(
                          list.map((entry, i) =>
                            i === at + 1 ? image : i === at ? (list[at + 1] ?? entry) : entry,
                          ),
                        ),
                    },
                  }),
                  h('button', {
                    class: 'icon',
                    title: 'Take it out',
                    textContent: '×',
                    disabled: list.length < 2,
                    on: { click: () => put(list.filter((_, i) => i !== at)) },
                  }),
                ]),
              );
            }),
          first.type === 'slides' &&
            button('Add pictures…', () =>
              pick(PICTURES, true, (files) => void app.addSlides(index, files)),
            ),
        ]),
      );
    }

    if (placeable(doc, app.space)) {
      sections.push(
        group(app.space === 'phone' ? 'Place on phones' : 'Place', [
          h('div', { class: 'grid' }, [
            frame(0, 'X'),
            frame(1, 'Y'),
            frame(2, 'Width'),
            frame(3, 'Height'),
          ]),
          h('div', { class: 'actions' }, [
            button('To front', () => app.restack(index, 'front')),
            button('Forward', () => app.restack(index, 'forward'), ']'),
            button('Backward', () => app.restack(index, 'backward'), '['),
            button('To back', () => app.restack(index, 'back')),
          ]),
        ]),
      );
    }
    sections.push(
      group('Shown on', [
        choice(
          'Screens',
          [
            ['all', 'Desktop and phones'],
            ['desktop', 'Desktop only'],
            ['phone', 'Phones only'],
          ],
          () => (set_('desktopOnly') ? 'desktop' : set_('phoneOnly') ? 'phone' : 'all'),
          (value) => {
            if (!app.doc) return;
            const once = withField(
              app.doc,
              index,
              'desktopOnly',
              value === 'desktop' ? true : undefined,
            );
            app.change(withField(once, index, 'phoneOnly', value === 'phone' ? true : undefined));
          },
        ),
        !phoneCanvas(doc) &&
          number(
            'Place in the phone column',
            () => amount('phoneOrder') ?? index + 1,
            (value) => set('phoneOrder', value),
            {
              min: 1,
            },
          ),
      ]),
    );
    return sections;
  }

  function pageFields(): HTMLElement[] {
    const doc = app.doc;
    if (!doc) {
      return [
        h('p', {
          class: 'empty',
          textContent:
            'This page is not one the editor changes yet. Pick a project from the list above, or make a new one.',
        }),
      ];
    }
    const set = (key: keyof ProjectDoc, value: unknown) => {
      if (!app.doc) return;
      const next = withKey(app.doc, key, value);
      app.change(next, { key: `page:${key}` });
    };
    return [
      h('div', { class: 'heading' }, [h('h2', { textContent: 'Page' })]),
      h('p', {
        class: 'hint',
        textContent:
          'Click anything on the page to change it. Drag pictures or clips in from your computer.',
      }),
      group('Heading', [
        area(
          'Title',
          () => (app.doc?.titleBreaks ?? [app.doc?.title ?? '']).join('\n'),
          (value) => {
            if (!app.doc) return;
            const broken = lines(value);
            if (broken.length === 0) return;
            const titled = { ...app.doc, title: broken.join(' ') };
            const next = withKey(titled, 'titleBreaks', broken.length > 1 ? broken : undefined);
            app.change(next, { key: 'page:title' });
          },
          'A new line here breaks the heading there.',
        ),
        text(
          'Client',
          () => app.doc?.client ?? '',
          (value) => set('client', value),
        ),
        text(
          'Category',
          () => app.doc?.category ?? '',
          (value) => set('category', value),
        ),
        area(
          'Credits',
          () => (app.doc?.credits ?? []).join('\n'),
          (value) => set('credits', lines(value)),
          'One to a line.',
        ),
        area(
          'Awards',
          () => (app.doc?.awards ?? []).join('\n'),
          (value) => set('awards', lines(value).length > 0 ? lines(value) : undefined),
          'One to a line. They run across the page under the title.',
        ),
      ]),
      group(app.space === 'phone' ? 'Canvas on phones' : 'Canvas', [
        placeable(doc, app.space)
          ? number(
              'Page height',
              () => (app.doc ? heightOf(app.doc, app.space) : undefined),
              (value) => {
                if (app.doc && value)
                  app.change(withHeight(app.doc, app.space, value), { key: 'page:height' });
              },
              { min: 100 },
            )
          : h('p', {
              class: 'hint',
              textContent:
                'On phones this page is a column: panels follow one another, in the order each is given.',
            }),
        app.space === 'desktop' &&
          area(
            'Lines across the page',
            () => (app.doc?.rules ?? []).join('\n'),
            (value) => {
              const heights = lines(value).map(Number).filter(Number.isFinite);
              set('rules', heights.length > 0 ? heights : undefined);
            },
            'How far down each thin line is drawn, one to a line.',
          ),
      ]),
      h('p', { class: 'hint address', textContent: `Address: ${app.path}` }),
    ];
  }

  function renderPages() {
    pages.hidden = !pagesOpen;
    if (!pagesOpen) return;
    const go = (path: string) => () => {
      pagesOpen = false;
      app.open(path);
    };
    const create = h('input', { type: 'text', placeholder: 'Title of a new page' });
    const make = async () => {
      if (!create.value.trim()) return;
      try {
        pagesOpen = false;
        await app.createPage(create.value);
      } catch (error) {
        app.toast(error instanceof Error ? error.message : String(error), true);
      }
    };
    create.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') void make();
    });
    pages.replaceChildren(
      ...FIXED.map(({ path, title: name }) =>
        h('div', { class: `page-row fixed${app.path === path ? ' here' : ''}` }, [
          h('button', { class: 'page-link', textContent: name, on: { click: go(path) } }),
        ]),
      ),
      h('div', { class: 'divider' }),
      ...app.projects.map((project, at) =>
        h('div', { class: `page-row${app.slug === project.slug ? ' here' : ''}` }, [
          h('span', { class: 'order', textContent: String(at + 1) }),
          h('button', {
            class: 'page-link',
            textContent: project.title,
            on: { click: go(`/${project.slug}/`) },
          }),
          h('button', {
            class: 'icon',
            title: 'Earlier',
            textContent: '↑',
            disabled: at === 0,
            on: { click: () => void app.movePage(project.slug, -1) },
          }),
          h('button', {
            class: 'icon',
            title: 'Later',
            textContent: '↓',
            disabled: at === app.projects.length - 1,
            on: { click: () => void app.movePage(project.slug, 1) },
          }),
          h('button', {
            class: 'icon',
            title: 'Delete this page',
            textContent: '×',
            on: {
              click: () => {
                if (
                  confirm(
                    `Delete “${project.title}”? Its file goes to the editor's trash, and it leaves the site when you publish.`,
                  )
                ) {
                  void app.removePage(project.slug);
                }
              },
            },
          }),
        ]),
      ),
      h('div', { class: 'new-page' }, [create, button('Add', () => void make())]),
    );
  }

  function render() {
    const doc = app.doc;
    title.textContent = doc?.title ?? FIXED.find((page) => page.path === app.path)?.title ?? 'Page';
    undo.disabled = !app.canUndo;
    redo.disabled = !app.canRedo;
    renderPages();

    spaces.replaceChildren(
      ...(['desktop', 'phone'] as const).map((space) =>
        h('button', {
          class: app.space === space ? 'on' : '',
          textContent: space === 'desktop' ? 'Desktop' : 'Phone',
          on: { click: () => app.setSpace(space) },
        }),
      ),
    );
    add.hidden = !doc;
    if (add.childElementCount === 0) {
      add.append(
        button('＋ Text', () => app.addText()),
        button('＋ Picture or clip', () =>
          pick(`${PICTURES},${CLIPS}`, true, (files) => void app.addFiles(files)),
        ),
        button(
          '＋ Film',
          () => pick(CLIPS, false, ([file]) => file && void app.addFilmFile(file)),
          'A video file, played on the page with its controls',
        ),
        button(
          '＋ Slideshow',
          () => pick(PICTURES, true, (files) => void app.addSlideshow(files)),
          'Several pictures, one after another',
        ),
        button('＋ Vimeo film', () => {
          const link = prompt('The film on Vimeo: its link or its number');
          if (link) app.addFilm(link);
        }),
      );
    }

    const selected = app.selected;
    const item = selected === undefined ? undefined : doc?.panels[selected];
    const key = `${app.path}|${app.space}|${selected ?? 'page'}|${item?.type ?? ''}|${doc ? 'doc' : 'none'}`;
    if (key !== built) {
      built = key;
      syncs = [];
      inspector.replaceChildren(
        ...(item && selected !== undefined ? panelFields(selected) : pageFields()),
      );
      inspector.scrollTop = 0;
    }
    for (const sync of syncs) sync();
  }

  // Publishing.
  const dialog = h('dialog', { class: 'publish' });
  document.body.append(dialog);

  async function openPublish() {
    dialog.replaceChildren(h('p', { textContent: 'Looking at what has changed…' }));
    if (!dialog.open) dialog.showModal();
    try {
      await app.settle();
      showStatus(await api.status());
    } catch (error) {
      dialog.replaceChildren(
        h('p', {
          class: 'bad',
          textContent: error instanceof Error ? error.message : String(error),
        }),
        h('div', { class: 'dialog-actions' }, [button('Close', () => dialog.close())]),
      );
    }
  }

  async function saveHosting(bucket: string, distribution: string) {
    try {
      const kept = await api.settings({
        target: { bucket: bucket.trim(), distribution: distribution.trim() },
      });
      if (!kept.target) {
        throw new Failed('That does not look like a bucket (s3://name) and a distribution ID.');
      }
      showStatus(await api.status());
    } catch (error) {
      app.toast(error instanceof Error ? error.message : String(error), true);
    }
  }

  function showStatus(status: Status) {
    const changed = pagesIn(status.changes);
    const target = status.settings.target;
    const bucket = h('input', {
      type: 'text',
      placeholder: 's3://bucket-name',
      value: target?.bucket ?? '',
    });
    const distribution = h('input', {
      type: 'text',
      placeholder: 'E1ABCDEFGHIJKL',
      value: target?.distribution ?? '',
    });
    const anyway = h('input', { type: 'checkbox' });
    const hosted = target !== undefined || status.settings.deploy !== undefined;
    const go = h('button', {
      class: 'primary',
      textContent: hosted ? 'Publish' : 'Keep a version',
      on: { click: () => void run(anyway.checked) },
    });
    if (status.other.length > 0) {
      go.disabled = true;
      anyway.addEventListener('change', () => (go.disabled = !anyway.checked));
    }
    const parts: (HTMLElement | null)[] = [
      h('h2', { textContent: 'Publish' }),
      status.changes.length === 0
        ? h('p', {
            textContent: status.published
              ? 'Nothing has changed since the site was last published.'
              : 'Nothing has changed.',
          })
        : h('p', {}, [
            `${status.changes.length} ${status.changes.length === 1 ? 'file has' : 'files have'} changed`,
            changed.length > 0 ? ` on ${changed.join(', ')}.` : '.',
          ]),
      status.published
        ? h('p', {
            class: 'hint',
            textContent: `Last published ${new Date(status.published).toLocaleString()}.`,
          })
        : null,
      status.other.length > 0
        ? h('div', { class: 'warning' }, [
            h('p', {
              textContent:
                'Files that are not content have changes that are not committed. The site is built from this computer as it is, so they would go out too:',
            }),
            h('pre', {
              textContent:
                status.other.slice(0, 10).join('\n') +
                (status.other.length > 10 ? `\n… and ${status.other.length - 10} more` : ''),
            }),
            h('label', { class: 'check' }, [anyway, h('span', { textContent: 'Publish anyway' })]),
          ])
        : null,
      status.settings.deploy
        ? h('p', {
            class: 'hint',
            textContent: `Published with: ${status.settings.deploy.join(' ')}`,
          })
        : h('details', { class: 'hosting', open: !hosted }, [
            h('summary', {
              textContent: hosted
                ? `Hosting: ${target?.bucket ?? ''}`
                : 'Hosting is not set up on this computer',
            }),
            h('p', {
              class: 'hint',
              textContent:
                'The S3 bucket and the CloudFront distribution the site is served from (the README says where to find them). Without them, Publish keeps a version but does not update the site.',
            }),
            row('Bucket', bucket),
            row('Distribution', distribution),
            button('Save', () => void saveHosting(bucket.value, distribution.value)),
          ]),
      h('div', { class: 'dialog-actions' }, [button('Cancel', () => dialog.close()), go]),
    ];
    dialog.replaceChildren(...parts.filter((part) => part !== null));
  }

  async function run(allowOther: boolean) {
    const log = h('pre', { class: 'log' });
    const close = button('Close', () => dialog.close());
    close.disabled = true;
    const heading = h('h2', { textContent: 'Publishing…' });
    dialog.replaceChildren(heading, log, h('div', { class: 'dialog-actions' }, [close]));
    try {
      const outcome = await api.publish(allowOther, (line) => {
        log.append(line + '\n');
        log.scrollTop = log.scrollHeight;
      });
      heading.textContent =
        outcome === 'live' ? 'Published' : outcome === 'kept' ? 'Version kept' : 'Not published';
      heading.className = outcome === 'failed' ? 'bad' : 'good';
    } catch (error) {
      heading.textContent = 'Not published';
      heading.className = 'bad';
      log.append(error instanceof Error ? error.message : String(error));
    }
    close.disabled = false;
  }

  return {
    element,
    render,
    /** Says whether the page is saved, being saved, or could not be. */
    status(state: 'saved' | 'saving' | 'unsaved' | 'error', message?: string) {
      saved.dataset.state = state;
      saved.textContent =
        state === 'saved'
          ? 'Saved'
          : state === 'error'
            ? 'Not saved'
            : state === 'saving'
              ? 'Saving…'
              : 'Edited';
      saved.title = message ?? '';
    },
  };
}
