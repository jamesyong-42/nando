/**
 * The editor's sidebar: the pages, what can be added, and the properties of whatever is
 * selected. It keeps nothing of its own: every field reads the document and changes it
 * through the editor (app.ts).
 */
import { isVideo, SIDE_WORKS } from '../../src/lib/works.ts';
import { cannotLean, leanOf, rises, travelOf } from '../../src/lib/panel-effects.ts';
import {
  angleOf,
  heightOf,
  highlighted,
  MEASURES,
  phoneCanvas,
  placeable,
  screensOf,
  styleOf,
  switched,
  withAngle,
  withField,
  withKey,
  withFrame,
  withHeight,
  withStyle,
  frameOf,
  type PanelDoc,
  type ProjectDoc,
} from '../lib/document.ts';
import { api, Failed, type Status } from './api.ts';
import type { App } from './app.ts';
import { h } from './dom.ts';
import { pagesIn } from '../lib/changes.ts';
import {
  moveRow,
  standing,
  withCard,
  withCardFrame,
  withGalleryHeight,
  withoutRow,
  type CardDoc,
  type ContactDoc,
  type HomeDoc,
  type IdentityDoc,
  type Standing,
} from '../lib/gallery.ts';
import { moveWork, withoutWork, withWork, type WorkDoc, type WorksDoc } from '../lib/works.ts';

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
  { path: `/${SIDE_WORKS}/`, title: 'Side works' },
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

/** Where a project can stand on the site, as the gallery's list of them says it. */
const STANDINGS: readonly (readonly [Standing, string])[] = [
  ['card', 'Card'],
  ['list', 'In the list'],
  ['index', 'Page only'],
  ['off', 'Off'],
];

export function createSide(app: App) {
  /** What brings each field up to date with the document; rebuilt with the fields. */
  let syncs: (() => void)[] = [];
  /** What the fields were last built for: rebuilt only when that changes. */
  let built = '';
  let builtFiles = '';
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
  const commentButton = h('button', {
    class: 'ghost',
    title: 'Mark what should change, on the running page: C holds a frame',
    on: { click: () => app.comment() },
  });
  const effectsButton = h('button', {
    class: 'ghost',
    title: 'How strong the site’s effects are: sliders beside the running page',
    textContent: 'Effects',
    on: { click: () => app.effects() },
  });

  const element = h('aside', { class: 'side' }, [
    h('header', { class: 'top' }, [pagesButton, h('div', { class: 'steps' }, [undo, redo])]),
    pages,
    h('div', { class: 'bar' }, [spaces, saved]),
    add,
    inspector,
    h('footer', { class: 'foot' }, [effectsButton, previewButton, commentButton, publishButton]),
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
      // A phone's canvas sets the type at measures of its own: there the fields are theirs.
      const phone = app.space === 'phone' && phoneCanvas(doc);
      const { copy } = MEASURES;
      sections.push(
        group('Text', [
          button(
            'Edit the text',
            () => app.editText(index),
            'Double-click the text, or press Enter',
          ),
          choice(
            'Style',
            [
              ['copy', 'Copy: blue'],
              ['quote', 'Pull quote: large yellow capitals'],
              ['note', 'Note: grey'],
            ],
            () => {
              const current = item();
              return current ? styleOf(current) : 'copy';
            },
            (style) => {
              if (app.doc) app.change(withStyle(app.doc, index, style));
            },
          ),
          h('div', { class: 'actions' }, [
            button(
              'Highlight',
              () => app.highlight(index, true),
              'The selected words in yellow: double-click the text and select them first. Or ⌘I',
            ),
            button(
              'Plain',
              () => app.highlight(index, false),
              'The selected words back as the rest of the text. With none selected: every highlight off',
            ),
          ]),
          source(() => {
            const current = item();
            return current && highlighted(current, app.space)
              ? 'Some words are highlighted. Select them and press Plain (or ⌘I again) to set them as the rest; Plain with nothing selected does it for all.'
              : 'Select words and press Highlight (or ⌘I) to set them in yellow.';
          }),
          h('div', { class: 'grid' }, [
            phone
              ? number(
                  'Size on phones',
                  () => amount('phoneSize') ?? copy.phoneSize,
                  (value) => set('phoneSize', value),
                  { min: 4 },
                )
              : number(
                  'Size',
                  () => amount('size') ?? copy.size,
                  (value) => set('size', value),
                  { min: 4 },
                ),
            phone
              ? number(
                  'Line height on phones',
                  () => amount('phoneLeading') ?? Math.round(copy.phoneLeading * 100) / 100,
                  (value) => set('phoneLeading', value),
                  { step: 0.01, min: 0.5 },
                )
              : number(
                  'Line height',
                  () => amount('leading') ?? 1.08,
                  (value) => set('leading', value),
                  {
                    step: 0.01,
                    min: 0.5,
                  },
                ),
          ]),
          h('p', {
            class: 'hint',
            textContent: phone
              ? `On phones only: the desktop’s page keeps its own. The site’s copy is ${copy.phoneSize} on ${Math.round(copy.phoneLeading * 100) / 100} here.`
              : `The site’s copy is ${copy.size} on ${copy.leading}. Phones have measures of their own: switch to Phone for them.`,
          }),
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

    if (first.type !== 'copy') {
      const onPhones = app.space === 'phone' && phoneCanvas(doc);
      const corner = onPhones ? 'phoneRadius' : 'radius';
      sections.push(
        group(onPhones ? 'Corners on phones' : 'Corners', [
          number(
            'Rounded by',
            () => amount(corner),
            (value) => set(corner, value),
            { optional: true, min: 0 },
          ),
          h('p', {
            class: 'hint',
            textContent: onPhones
              ? 'Empty: as on the desktop. Nothing as wide as the screen is rounded.'
              : 'Empty: a picture has 2, anything else none, and nothing as wide as the page is rounded. A number rounds it whatever its width; on phones nothing as wide as the screen is rounded.',
          }),
        ]),
      );
    }

    // What the panel really does on the layout that is being edited.
    if (first.type !== 'copy') {
      const effect = (
        label: string,
        key: 'parallax' | 'tilt' | 'rise',
        shows: (panel: PanelDoc) => boolean,
        about: (panel: PanelDoc) => string,
        possible: (panel: PanelDoc) => boolean = () => true,
      ) => {
        const box = check(
          label,
          () => {
            const current = item();
            return current !== undefined && shows(current);
          },
          (on) => {
            const current = item();
            if (current) set(key, switched(current, key, on, shows));
          },
        );
        const input = box.querySelector('input');
        const hint = h('p', { class: 'hint' });
        syncs.push(() => {
          const current = item();
          if (!current) return;
          hint.textContent = about(current);
          if (input) input.disabled = !possible(current);
        });
        return h('div', { class: 'switch' }, [box, hint]);
      };
      const cannot = {
        copy: '',
        controls: 'Not here: its controls have to hold still under the pointer.',
        sides: 'Not here: it runs off the sides of the page, and they would show.',
        phone: 'Not here: only phones show it, and they have no pointer.',
        turned:
          'Not here: it stands turned. At angle 0, on the desktop and on phones, it leans again.',
      };
      const canvas = app.space;
      sections.push(
        group('How it moves', [
          effect(
            'Parallax',
            'parallax',
            (panel) => travelOf(panel, canvas) !== undefined,
            () => 'It travels a little on its own as the page scrolls.',
          ),
          effect(
            '3D plane',
            'tilt',
            (panel) => leanOf(panel) !== undefined,
            (panel) => {
              const reason = cannotLean(panel);
              return reason ? cannot[reason] : 'It leans away under the pointer.';
            },
            (panel) => cannotLean(panel) === undefined,
          ),
          effect(
            'Rise',
            'rise',
            (panel) => rises(panel, canvas),
            (panel) =>
              panel.type !== 'copy' && panel.rise === undefined && !rises(panel, canvas)
                ? 'It comes up 10 px as it appears. Off here, as its parallax already brings it in.'
                : 'It comes up 10 px as it appears on the screen.',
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
            number(
              'Angle',
              () => {
                const current = item();
                return current ? angleOf(current, app.space) : 0;
              },
              (value) => {
                if (app.doc) {
                  app.change(withAngle(app.doc, index, value ?? 0, app.space), {
                    key: `panel:${index}:angle`,
                  });
                }
              },
              { optional: true },
            ),
          ]),
          h('p', {
            class: 'hint',
            textContent:
              'Turn it with the round handle over its box: Shift goes in steps of 15°. Angle 0 stands it straight again.',
          }),
          app.space === 'phone' &&
            first.type !== 'copy' &&
            check(
              'At least as tall as the screen',
              () => set_('phoneFullHeight'),
              (value) => set('phoneFullHeight', value || undefined),
            ),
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
          () => {
            const current = item();
            return app.doc && current ? screensOf(app.doc, current) : 'all';
          },
          (value) => app.showOn(index, value),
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
      ...(app.projects.find((entry) => entry.slug === app.slug)?.off
        ? [
            h('p', {
              class: 'hint',
              textContent:
                'This page is off: it is not on the site. The list of projects in the Gallery’s sidebar puts it back.',
            }),
          ]
        : []),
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
        check(
          'Category against the right edge',
          () => app.doc?.categoryRight ?? false,
          (value) => set('categoryRight', value || undefined),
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

  // The gallery, the opening and the contact page: each is drawn from a data file.
  const gallery = () => (app.data?.name === 'home' ? (app.data.value as HomeDoc) : undefined);

  /** A list of the projects on the site to choose one from. */
  function projectChoice() {
    const options = app.projects.map((entry) =>
      h('option', { value: entry.slug, textContent: entry.title }),
    );
    // One that is switched off has no page to lead to.
    syncs.push(() => {
      for (const option of options) {
        option.hidden = option.disabled = gallery()?.off?.includes(option.value) ?? false;
      }
    });
    return h('select', {}, options);
  }

  function cardFields(index: number): HTMLElement[] {
    const card = () => gallery()?.featured[index];
    const set = (change: (card: CardDoc) => CardDoc, key: string) => {
      const home = gallery();
      if (home) app.change(withCard(home, index, change), { key: `card:${index}:${key}` });
    };
    const frame = (at: 0 | 1 | 2 | 3, label: string) =>
      number(
        label,
        () => (app.space === 'desktop' ? card()?.frame : card()?.phoneFrame)?.[at],
        (value) => {
          const home = gallery();
          const now = card();
          if (!home || !now || value === undefined) return;
          const box: [number, number, number, number] = [
            ...(app.space === 'desktop' ? now.frame : now.phoneFrame),
          ];
          box[at] = at >= 2 ? Math.max(8, value) : value;
          app.change(withCardFrame(home, index, box, app.space), { key: `card:${index}:frame` });
        },
      );
    return [
      h('div', { class: 'heading' }, [
        h('h2', { textContent: 'Card' }),
        h('div', { class: 'actions' }, [button('Remove', () => app.remove(index), '⌫')]),
      ]),
      group('Leads to', [
        choice(
          'Project',
          app.projects.filter(({ off }) => !off).map((entry) => [entry.slug, entry.title] as const),
          () => card()?.project ?? '',
          (project) => set((old) => ({ ...old, project }), 'project'),
        ),
        text(
          'Title',
          () => card()?.title ?? '',
          (title) => set((old) => ({ ...old, title }), 'title'),
        ),
        check(
          'Its title crosses the window: under the pointer, on phones mid-screen',
          () => card()?.hoverTitle ?? false,
          (on) => set((old) => withKey(old, 'hoverTitle', on || undefined), 'hover'),
        ),
      ]),
      group(app.space === 'phone' ? 'Place on phones' : 'Place', [
        h('div', { class: 'grid' }, [
          frame(0, 'X'),
          frame(1, 'Y'),
          frame(2, 'Width'),
          frame(3, 'Height'),
        ]),
        number(
          'Rounded corners, on both',
          () => card()?.radius,
          (radius) => set((old) => ({ ...old, radius: radius ?? 0 }), 'radius'),
          { min: 0 },
        ),
        check(
          'Desktop only',
          () => card()?.desktopOnly ?? false,
          (on) => set((old) => withKey(old, 'desktopOnly', on || undefined), 'screens'),
        ),
      ]),
      group('What it shows', [
        button('Replace its video…', () =>
          pick(CLIPS, false, ([file]) => file && void app.replaceCardVideo(index, file)),
        ),
        button('Replace its poster…', () =>
          pick(PICTURES, false, ([file]) => file && void app.replaceCardPoster(index, file)),
        ),
      ]),
    ];
  }

  function galleryFields(): HTMLElement[] {
    const set = (change: (home: HomeDoc) => HomeDoc, key: string) => {
      const home = gallery();
      if (home) app.change(change(home), { key: `gallery:${key}` });
    };
    const forCard = projectChoice();
    const forRow = projectChoice();
    return [
      h('div', { class: 'heading' }, [h('h2', { textContent: 'Gallery' })]),
      h('p', {
        class: 'hint',
        textContent: 'Click a card to change it; drag it to move it, or its corners to size it.',
      }),
      group('The page', [
        area(
          'Statement',
          () => gallery()?.statement ?? '',
          (statement) => set((home) => ({ ...home, statement }), 'statement'),
        ),
        app.space === 'desktop' &&
          number(
            'Height',
            () => gallery()?.height,
            (value) => value && set((home) => withGalleryHeight(home, value), 'height'),
            { min: 100 },
          ),
        check(
          'Deal the cards anew on every visit',
          () => gallery()?.deal ?? true,
          (on) => set((home) => withKey(home, 'deal', on ? undefined : false), 'deal'),
        ),
        h('p', {
          class: 'hint',
          textContent:
            'The places stay as they are set here, and each visit finds other projects in them, with other corners. The preview shows one deal. A card for the desktop only keeps its place.',
        }),
        app.space === 'desktop' &&
          number(
            'The list starts at',
            () => gallery()?.archiveTop,
            (value) =>
              value !== undefined && set((home) => ({ ...home, archiveTop: value }), 'archive'),
          ),
        app.space === 'desktop' &&
          area(
            'Lines across the page',
            () => (gallery()?.rules ?? []).join('\n'),
            (value) =>
              set(
                (home) => ({ ...home, rules: lines(value).map(Number).filter(Number.isFinite) }),
                'rules',
              ),
            'How far down each thin line is drawn, one to a line.',
          ),
      ]),
      group('Projects', [
        h('p', {
          class: 'hint',
          textContent:
            'Where each project stands. “Page only”: not in the gallery, but it has its page and is in the project index. “Off”: not on the site at all; it stays here. A card or a row that leaves is kept, and comes back as it was.',
        }),
        listing(() => {
          const home = gallery();
          if (!home) return [];
          return app.projects.map((entry) => {
            const now = standing(home, entry.slug);
            const where = h(
              'select',
              { title: `Where “${entry.title}” stands` },
              STANDINGS.map(([value, name]) =>
                h('option', { value, textContent: name, selected: value === now }),
              ),
            );
            where.addEventListener('change', () => {
              const [to] = STANDINGS[where.selectedIndex] ?? [];
              if (to) void app.stand(entry.slug, to);
            });
            return h('label', { class: `page-row standing${now === 'off' ? ' off' : ''}` }, [
              h('span', { class: 'page-link', textContent: entry.title }),
              where,
            ]);
          });
        }),
      ]),
      group('A new card', [
        row('For the project', forCard),
        button('Choose its video…', () =>
          pick(CLIPS, false, ([file]) => file && void app.addCard(forCard.value, file)),
        ),
      ]),
      group('The list under the cards', [
        listing(() => {
          const home = gallery();
          const rows = home?.archive ?? [];
          return rows.map((entry, at) =>
            h('div', { class: 'page-row' }, [
              h('button', {
                class: 'page-link',
                title: `Rename (leads to /${entry.project}/)`,
                textContent: entry.title,
                on: {
                  click: () => {
                    const title = prompt('The row’s title', entry.title);
                    if (title && home) {
                      app.change({
                        ...home,
                        archive: rows.map((old, i) => (i === at ? { ...old, title } : old)),
                      });
                    }
                  },
                },
              }),
              h('button', {
                class: 'icon',
                title: 'Earlier',
                textContent: '↑',
                disabled: at === 0,
                on: { click: () => home && app.change(moveRow(home, at, -1)) },
              }),
              h('button', {
                class: 'icon',
                title: 'Later',
                textContent: '↓',
                disabled: at === rows.length - 1,
                on: { click: () => home && app.change(moveRow(home, at, 1)) },
              }),
              h('button', {
                class: 'icon',
                title: 'Take it out',
                textContent: '×',
                on: { click: () => home && app.change(withoutRow(home, at)) },
              }),
            ]),
          );
        }),
        row('A new row for', forRow),
        button('Choose its picture…', () =>
          pick(PICTURES, false, ([file]) => file && void app.addArchiveRow(forRow.value, file)),
        ),
      ]),
    ];
  }

  function openingFields(): HTMLElement[] {
    const identity = () => app.data?.value as IdentityDoc | undefined;
    const work = () => identity()?.work;
    const setWork = (key: keyof IdentityDoc['work'], value: unknown) => {
      const now = identity();
      if (now) app.change({ ...now, work: withKey(now.work, key, value) }, { key: `work:${key}` });
    };
    return [
      h('div', { class: 'heading' }, [h('h2', { textContent: 'Opening' })]),
      group('The page', [
        area(
          'Statement',
          () => identity()?.intro.statement ?? '',
          (statement) => {
            const now = identity();
            if (now && statement.trim()) {
              app.change({ ...now, intro: { ...now.intro, statement } }, { key: 'opening' });
            }
          },
        ),
        h('p', {
          class: 'hint',
          textContent:
            'The signature and the lettering are artwork: they are changed in the site’s files. The gallery under this page is edited as “Gallery”.',
        }),
      ]),
      group('The menu’s link, beside “Contact”', [
        check(
          'In the menu',
          () => !work()?.hidden,
          (on) => setWork('hidden', on ? undefined : true),
        ),
        text(
          'Name',
          () => work()?.label ?? '',
          (label) => {
            // Half-way through a new name there may be none: the last one is kept until then.
            if (label.trim()) setWork('label', label);
          },
        ),
        choice(
          'Leads to',
          [
            ['', 'The gallery'],
            [SIDE_WORKS, 'The side works'],
            ...app.projects
              .filter(({ off }) => !off)
              .map((entry) => [entry.slug, entry.title] as const),
          ],
          () => work()?.page ?? '',
          (page) => setWork('page', page || undefined),
        ),
        h('p', {
          class: 'hint',
          textContent:
            'It is the same on every page of the site. While there are no side works yet, it leads to the gallery. For another page, make one from the list of pages above, then choose it here.',
        }),
      ]),
    ];
  }

  function contactFields(): HTMLElement[] {
    const contact = () => app.data?.value as ContactDoc | undefined;
    const link = (label: string, key: 'linkedin' | 'instagram') =>
      text(
        label,
        () => contact()?.[key] ?? '',
        (value) => {
          const now = contact();
          // Half an address is not one: it is kept once it is whole.
          if (now && URL.canParse(value)) app.change({ ...now, [key]: value }, { key });
        },
      );
    return [
      h('div', { class: 'heading' }, [h('h2', { textContent: 'Contact' })]),
      group('The page', [
        area(
          'About',
          () => (contact()?.bio ?? []).join('\n\n'),
          (value) => {
            const now = contact();
            const bio = value
              .split(/\n\s*\n/)
              .map((paragraph) => paragraph.trim())
              .filter(Boolean);
            if (now && bio.length > 0) app.change({ ...now, bio }, { key: 'bio' });
          },
          'An empty line starts a new paragraph.',
        ),
        link('LinkedIn', 'linkedin'),
        link('Instagram', 'instagram'),
        h('p', {
          class: 'hint',
          textContent: 'The WeChat code is artwork: it is changed in the site’s files.',
        }),
      ]),
    ];
  }

  function worksFields(): HTMLElement[] {
    const doc = () => (app.data?.name === 'works' ? (app.data.value as WorksDoc) : undefined);
    const set = (index: number, key: keyof WorkDoc, value: unknown) => {
      const now = doc();
      if (now) {
        app.change(
          withWork(now, index, (work) => withKey(work, key, value)),
          { key: `work:${index}:${key}` },
        );
      }
    };
    const works = doc()?.works ?? [];
    const step = (
      label: string,
      title: string,
      disabled: boolean,
      to: (now: WorksDoc) => WorksDoc,
    ) =>
      h('button', {
        class: 'icon',
        title,
        textContent: label,
        disabled,
        on: {
          click: () => {
            const now = doc();
            if (now) app.change(to(now), { now: true });
          },
        },
      });
    return [
      h('div', { class: 'heading' }, [h('h2', { textContent: 'Side works' })]),
      group('The page', [
        button('＋ Pictures and videos…', () =>
          pick(`${PICTURES},${CLIPS}`, true, (files) => void app.addWorks(files)),
        ),
        h('p', {
          class: 'hint',
          textContent:
            'Or drop files onto the page. Each becomes a work, in the order below. On the site the page goes round without end once there are enough of them, and a work that is pressed opens large with its description: “Preview” shows it. The menu’s link leads here once there is a work (Opening, “The menu’s link”).',
        }),
        text(
          'Title of the page',
          () => doc()?.title ?? '',
          (title) => {
            const now = doc();
            if (now && title.trim()) app.change({ ...now, title }, { key: 'works:title' });
          },
          'In the browser’s tab, and for screen readers.',
        ),
      ]),
      ...works.map((work, index) =>
        h('section', { class: 'group work-group' }, [
          h('div', { class: 'page-row' }, [
            h('img', { class: 'work-thumb', src: work.poster ?? work.src, alt: '' }),
            h('span', { class: 'page-link', textContent: `${index + 1}` }),
            step('↑', 'Earlier', index === 0, (now) => moveWork(now, index, -1)),
            step('↓', 'Later', index === works.length - 1, (now) => moveWork(now, index, 1)),
            step('×', 'Remove it', false, (now) => withoutWork(now, index)),
          ]),
          text(
            'Title',
            () => doc()?.works[index]?.title ?? '',
            (title) => title.trim() && set(index, 'title', title),
          ),
          area(
            'Description',
            () => doc()?.works[index]?.text ?? '',
            (value) => set(index, 'text', value.trim() ? value : undefined),
          ),
          isVideo(work.src) &&
            check(
              'It has sound: visitors can turn it on when it is open',
              () => doc()?.works[index]?.sound ?? false,
              (on) => set(index, 'sound', on || undefined),
            ),
          button('Replace the file…', () =>
            pick(
              `${PICTURES},${CLIPS}`,
              false,
              ([file]) => file && void app.replaceWork(index, file),
            ),
          ),
        ]),
      ),
    ];
  }

  function dataFields(selected: number | undefined): HTMLElement[] {
    const name = app.data?.name;
    if (name === 'home') {
      return selected !== undefined && gallery()?.featured[selected]
        ? cardFields(selected)
        : galleryFields();
    }
    if (name === 'works') return worksFields();
    return name === 'identity' ? openingFields() : contactFields();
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
        h(
          'div',
          {
            class: `page-row${app.slug === project.slug ? ' here' : ''}${project.off ? ' off' : ''}`,
          },
          [
            h('span', { class: 'order', textContent: String(at + 1) }),
            h('button', {
              class: 'page-link',
              title: project.off ? 'Off: not on the site' : '',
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
          ],
        ),
      ),
      h('div', { class: 'new-page' }, [create, button('Add', () => void make())]),
    );
  }

  function render() {
    const doc = app.doc;
    title.textContent = doc?.title ?? FIXED.find((page) => page.path === app.path)?.title ?? 'Page';
    undo.disabled = !app.canUndo;
    redo.disabled = !app.canRedo;
    commentButton.replaceChildren(
      'Comment',
      ...(app.comments > 0
        ? [h('span', { class: 'c-count', textContent: String(app.comments) })]
        : []),
    );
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
    const key = `${app.path}|${app.space}|${selected ?? 'page'}|${item?.type ?? ''}|${doc ? 'doc' : (app.data?.name ?? 'none')}|${app.projects.length}`;
    // The side works' form has a part for each: built again as they come, go and change places.
    const files =
      app.data?.name === 'works'
        ? (app.data.value as WorksDoc).works.map(({ src }) => src).join(' ')
        : '';
    if (key !== built || files !== builtFiles) {
      const { scrollTop } = inspector;
      const again = key === built;
      built = key;
      builtFiles = files;
      syncs = [];
      inspector.replaceChildren(
        ...(app.data
          ? dataFields(selected)
          : item && selected !== undefined
            ? panelFields(selected)
            : pageFields()),
      );
      // The site's background is there on every page while nothing on it is selected.
      if (selected === undefined) {
        const { element: background } = app.background;
        const first = inspector.querySelector('.group');
        if (first) first.before(background);
        else inspector.append(background);
      }
      inspector.scrollTop = again ? scrollTop : 0;
    }
    for (const sync of syncs) sync();
    app.background.show();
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

  async function saveThrough(push: boolean) {
    try {
      await api.settings({ push });
      showStatus(await api.status());
    } catch (error) {
      app.toast(error instanceof Error ? error.message : String(error), true);
    }
  }

  function showStatus(status: Status) {
    const changed = pagesIn(status.changes);
    const target = status.settings.target;
    const through = status.way === 'repository';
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
    const hosted = status.way !== 'none';
    const pushes = h('input', {
      type: 'checkbox',
      checked: through,
      on: { change: () => void saveThrough(pushes.checked) },
    });
    const go = h('button', {
      class: 'primary',
      textContent: hosted ? 'Publish' : 'Keep a version',
      on: { click: () => void run(anyway.checked) },
    });
    // The repository builds from what is committed, so what else has changed stays here.
    const others = through ? [] : status.other;
    if (others.length > 0) {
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
      through
        ? h('p', {
            class: 'hint',
            textContent:
              'Publishing sends the content to the repository, which builds the site and puts it online. That takes a few minutes; this window follows it to the end.',
          })
        : null,
      others.length > 0
        ? h('div', { class: 'warning' }, [
            h('p', {
              textContent:
                'Files that are not content have changes that are not committed. The site is built from this computer as it is, so they would go out too:',
            }),
            h('pre', {
              textContent:
                others.slice(0, 10).join('\n') +
                (others.length > 10 ? `\n… and ${others.length - 10} more` : ''),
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
              textContent: through
                ? 'Hosting: through the repository'
                : hosted
                  ? `Hosting: ${target?.bucket ?? ''}`
                  : 'Hosting is not set up on this computer',
            }),
            status.remote
              ? h('label', { class: 'check' }, [
                  pushes,
                  h('span', { textContent: 'Publish through the repository' }),
                ])
              : null,
            ...(through
              ? []
              : [
                  h('p', {
                    class: 'hint',
                    textContent:
                      'The S3 bucket and the CloudFront distribution the site is served from (the README says where to find them). Without them, Publish keeps a version but does not update the site.',
                  }),
                  row('Bucket', bucket),
                  row('Distribution', distribution),
                  button('Save', () => void saveHosting(bucket.value, distribution.value)),
                ]),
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
        outcome === 'live'
          ? 'Published'
          : outcome === 'sent'
            ? 'Sent to the repository'
            : outcome === 'kept'
              ? 'Version kept'
              : 'Not published';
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
