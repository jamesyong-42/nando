/**
 * The editor (`pnpm editor`; README, "The editor"). The site's own page stands in a frame,
 * at rest, and is edited where it stands; every change is a change to the project's
 * JSON, saved as it is made, and the page is drawn again by the site itself.
 */
import './editor.css';
import { SIDE_WORKS } from '../../src/lib/works.ts';
import { addWork, nameFrom, refiled, withWork, type WorksDoc } from '../lib/works.ts';
import {
  addPanel,
  converted,
  duplicatePanel,
  fitHeight,
  frameOf,
  newClip,
  newCopy,
  newFilm,
  newImage,
  newSlides,
  phoneReorder,
  placeable,
  removePanel,
  restack,
  vimeoId,
  withAngle,
  withField,
  withKey,
  withFrame,
  withHeight,
  withoutHighlights,
  withPanel,
  withScreens,
  type PanelDoc,
  type ProjectDoc,
  type Screens,
  type Space,
} from '../lib/document.ts';
import { plain, withZoom, zoomOf } from '../lib/crop.ts';
import type { Box } from '../lib/geometry.ts';
import {
  addCard as addGalleryCard,
  addRow,
  faceIn,
  faceOf,
  sheet,
  stand as stood,
  withCard,
  withCardFrame,
  withGalleryHeight,
  withoutCard,
  type DataName,
  type HomeDoc,
  type Standing,
} from '../lib/gallery.ts';
import { History } from '../lib/history.ts';
import { slugFrom, slugOk } from '../lib/names.ts';
import { api, type Listed } from './api.ts';
import type { App } from './app.ts';
import { createBackground } from './background.ts';
import { createComments } from './comments.ts';
import { h, typing } from './dom.ts';
import { createEffects } from './effects.ts';
import { place, placePoster, placeVideo, type Placed } from './media.ts';
import { CASE_STUDY, GALLERY, Page } from './page.ts';
import { createSide } from './side.ts';

interface Snapshot {
  /** A case study, or one of the site's data files: `slug` and `data` say which. */
  doc: unknown;
  selected: number | undefined;
}

const SHELL = '/__edit';
/** How long a change waits for more of its kind before it is saved. */
const SAVE_AFTER_MS = 350;
/** How long to wait for the server to say the page has changed before looking anyway. */
const REFRESH_AFTER_MS = 2500;

let projects: Listed[] = [];
let path = decodeURI(location.pathname.slice(SHELL.length)) || '/';
if (path === '/') path = '/home/';
let mode: 'edit' | 'preview' = 'edit';
let space: Space = 'desktop';
let page: Page | undefined;
let slug: string | undefined;
/** The data file the page in the frame is drawn from, if it is not a case study. */
let data: DataName | undefined;
let steps: History<Snapshot> | undefined;
/** Each page's steps back, kept while the editor is open. */
const sessions = new Map<string, History<Snapshot>>();

/** Which of the site's data files each of its own pages is edited through. */
const DATA: Record<string, DataName> = {
  '/home/': 'home',
  '/': 'identity',
  '/intro/': 'identity',
  '/contact/': 'contact',
  [`/${SIDE_WORKS}/`]: 'works',
};
/** A panel copied with ⌘C. */
let copied: PanelDoc | undefined;
/** A text to open for typing once the page shows it. */
let typeInto: number | undefined;
/** Where the frame was scrolled to before it was loaded again. */
let scrollTo: number | undefined;
let loads = 0;
/** The page last asked for again at rest: asked once, so a page that cannot be is left. */
let retried: string | undefined;

const frame = h('iframe', { class: 'frame', title: 'The page' });
const stage = h('div', { class: 'stage' }, [frame]);
const back = h('button', {
  class: 'back',
  textContent: 'Edit',
  title: 'Back to editing (⌘E)',
  on: { click: () => setMode('edit') },
});
const toasts = h('div', { class: 'toasts' });
/** The sliders of the effects' strengths, beside the page while it runs. */
const effects = createEffects({
  page: () => {
    const doc = frame.contentDocument;
    const win = frame.contentWindow;
    if (mode !== 'preview' || !doc || win?.location.origin !== location.origin) return undefined;
    return win.location.pathname.startsWith(SHELL) ? undefined : { doc, win };
  },
  told: (error) => told(error),
  shown: (open) => {
    if (open) document.body.dataset.effects = '';
    else delete document.body.dataset.effects;
    tune.setAttribute('aria-pressed', String(open));
  },
});
const tune = h('button', {
  class: 'tune',
  textContent: 'Effects',
  title: 'How strong the site’s effects are',
  ariaPressed: 'false',
  on: { click: () => effects.toggle() },
});
/** The site's background, in the sidebar of every page. */
const background = createBackground({
  page: () => {
    const win = frame.contentWindow;
    if (win?.location.origin !== location.origin) return undefined;
    return win.location.pathname.startsWith(SHELL)
      ? undefined
      : (frame.contentDocument ?? undefined);
  },
  space: () => space,
  status: (state) => side.status(state),
  told: (error) => told(error),
});
/** What a page is called, where the editor speaks of it. */
const PLACES: Record<string, string> = {
  '/': 'the opening',
  '/intro/': 'the opening',
  '/home/': 'the gallery',
  '/contact/': 'the contact page',
  [`/${SIDE_WORKS}/`]: 'the side works',
};
/** The comments made on the running page: C holds its frame, and the frame is marked. */
const comments = createComments({
  frame,
  page: () => {
    const doc = frame.contentDocument;
    const win = frame.contentWindow;
    if (mode !== 'preview' || !doc || win?.location.origin !== location.origin) return undefined;
    return win.location.pathname.startsWith(SHELL) ? undefined : { doc, win };
  },
  space: () => space,
  go: (address, layout) => {
    space = layout;
    document.body.dataset.space = space;
    path = address.replace(/\?.*$/, '');
    scrollTo = undefined;
    history.pushState(null, '', SHELL + path);
    frame.src = address;
  },
  title: (place) =>
    projects.find((project) => `/${project.slug}/` === place)?.title ?? PLACES[place] ?? place,
  toast,
  told: (error) => told(error),
  counted: () => side.render(),
});
/** What floats over the page while it is previewed. */
const floaters = h('div', { class: 'floaters' }, [tune, comments.pill, back]);

function toast(message: string, bad = false) {
  const note = h('div', { class: bad ? 'toast bad' : 'toast', textContent: message });
  toasts.append(note);
  setTimeout(() => note.remove(), bad ? 9000 : 3500);
}

const told = (error: unknown) =>
  toast(error instanceof Error ? error.message : String(error), true);

// Saving. One request at a time; a change made meanwhile is saved after it.
let unsaved = false;
let saving: Promise<void> | undefined;
let saveTimer = 0;
let refreshTimer = 0;
let refreshWanted = false;

/** Whether something has changed since the last save began: asked afresh after each wait. */
function edited(): boolean {
  return unsaved;
}

function save(now = false) {
  unsaved = true;
  side.status('unsaved');
  clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => void flush(), now ? 0 : SAVE_AFTER_MS);
}

async function flush(): Promise<void> {
  clearTimeout(saveTimer);
  if (saving) {
    await saving;
    return flush();
  }
  const file = data;
  if (!unsaved || !steps || !(slug ?? file)) return;
  unsaved = false;
  const target = slug;
  const doc = steps.present.doc;
  side.status('saving');
  saving = (async () => {
    try {
      const { changed } = target
        ? await api.save(target, doc as ProjectDoc)
        : file
          ? await api.saveData(file, doc)
          : { changed: false };
      if (!edited()) side.status('saved');
      // The list of pages shows each by its title.
      if (target) {
        const { title } = doc as ProjectDoc;
        projects = projects.map((entry) => (entry.slug === target ? { ...entry, title } : entry));
      }
      // …and those that are switched off as such.
      if (!target && file === 'home') {
        const { off = [] } = doc as HomeDoc;
        projects = projects.map((entry) =>
          withKey(entry, 'off', off.includes(entry.slug) ? true : undefined),
        );
      }
      if (changed) {
        clearTimeout(refreshTimer);
        refreshTimer = window.setTimeout(refreshSoon, REFRESH_AFTER_MS);
      }
    } catch (error) {
      side.status('error', error instanceof Error ? error.message : String(error));
      told(error);
    }
  })();
  await saving;
  saving = undefined;
  if (edited()) return flush();
}

function refreshSoon() {
  clearTimeout(refreshTimer);
  refreshWanted = true;
  void refresh();
}

async function refresh() {
  if (!refreshWanted || !page || page.busy || mode !== 'edit') return;
  refreshWanted = false;
  await page.refresh(path);
  side.render();
  if (typeInto !== undefined && page.current) {
    const index = typeInto;
    typeInto = undefined;
    page.edit(index);
  }
}

/** Resolves when the server next says the site has changed, or after a moment. */
function changed(): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(done, REFRESH_AFTER_MS);
    function done() {
      clearTimeout(timer);
      waiting.delete(done);
      resolve();
    }
    waiting.add(done);
  });
}
const waiting = new Set<() => void>();

import.meta.hot?.on('edit:changed', () => {
  for (const done of [...waiting]) done();
  if (mode !== 'preview') refreshSoon();
  // A strength or a background saved from here is already on the page in the frame.
  else if (!effects.ownChange && !background.own) frame.contentWindow?.location.reload();
});

// The document and its steps.
function show() {
  const home = gallery();
  page?.show(fresh() ?? (home ? sheet(home) : undefined), steps?.present.selected, space);
  side.render();
}

function change(
  next: unknown,
  options: { key?: string; select?: number | undefined; now?: boolean } = {},
) {
  if (!steps) return;
  const selected = 'select' in options ? options.select : steps.present.selected;
  steps.push({ doc: next, selected }, options.key);
  show();
  save(options.now);
}

function select(index: number | undefined) {
  if (!steps || steps.present.selected === index) return;
  steps.present = { ...steps.present, selected: index };
  show();
}

function step(back: boolean) {
  if (!steps) return;
  page?.finish();
  if (!(back ? steps.undo() : steps.redo())) return;
  show();
  save(true);
}

async function loadProjects() {
  projects = (await api.site()).projects;
}

/** Shows a page of the site in the frame. */
function open(to: string) {
  void flush().then(() => {
    path = to;
    scrollTo = undefined;
    history.pushState(null, '', SHELL + to);
    frame.src = to + (mode === 'edit' ? '?edit' : '');
  });
}

function setMode(next: 'edit' | 'preview') {
  if (mode === next || !comments.leave()) return;
  page?.finish();
  void Promise.all([flush(), effects.settle(), background.settle()]).then(() => {
    mode = next;
    scrollTo = frame.contentWindow?.scrollY;
    document.body.dataset.mode = mode;
    frame.src = path + (mode === 'edit' ? '?edit' : '');
  });
}

function setSpace(next: Space) {
  page?.finish();
  space = next;
  document.body.dataset.space = space;
  // The frame takes its new width first, and the page its other layout.
  requestAnimationFrame(show);
  side.render();
}

async function bind() {
  const load = ++loads;
  const doc = frame.contentDocument;
  const win = frame.contentWindow;
  // An empty frame, before its first page, says it has loaded too.
  if (!doc || win?.location.origin !== location.origin) return;
  if (win.location.pathname.startsWith(SHELL)) return;
  path = win.location.pathname;
  if (location.pathname !== SHELL + path) history.replaceState(null, '', SHELL + path);
  slug = projects.find((project) => `/${project.slug}/` === path)?.slug;
  data = slug ? undefined : DATA[path];
  page = undefined;
  steps = undefined;
  doc.addEventListener('keydown', keys);
  if (scrollTo !== undefined) win.scrollTo(0, scrollTo);
  comments.bound();
  // A page drawn from what is saved: the background chosen here may be ahead of that.
  background.apply();

  if (mode === 'preview') {
    // A page opened here was drawn from what is saved: the sliders may be ahead of that.
    effects.apply();
    side.render();
    return;
  }
  if (!('still' in doc.documentElement.dataset)) {
    // A link was followed out of the page at rest: show where it led, at rest too.
    if (retried !== path) {
      retried = path;
      win.location.replace(`${path}?edit`);
    }
    return;
  }
  page = new Page(
    doc,
    win,
    {
      select,
      frame: (index, box, crop) => {
        const home = gallery();
        const project = fresh();
        if (home) change(withCardFrame(home, index, box, space));
        if (!project) return;
        const placed = withFrame(project, index, box, space);
        change(fitHeight(crop ? withField(placed, index, crop.field, crop.crop) : placed, space));
      },
      angle: (index, degrees) => {
        const project = fresh();
        if (project) change(withAngle(project, index, degrees, space));
      },
      crop: (index, field, crop) => {
        const project = fresh();
        if (project) change(withField(project, index, field, crop));
      },
      order: (index, before) => {
        const project = fresh();
        if (project) change(phoneReorder(project, index, before), { now: true });
      },
      height: (units) => {
        const home = gallery();
        const project = fresh();
        if (home && space === 'desktop') change(withGalleryHeight(home, units));
        if (project) change(withHeight(project, space, units));
      },
      text: (index, field, paragraphs, height) => {
        const project = fresh();
        if (!project) return;
        if (paragraphs.length === 0) {
          change(removePanel(project, index), { select: undefined, now: true });
          return;
        }
        const typed = withField(project, index, field, paragraphs);
        const sized = withPanel(typed, index, (item) =>
          space === 'desktop' && height > 0
            ? { ...item, frame: [item.frame[0], item.frame[1], item.frame[2], height] }
            : item,
        );
        change(fitHeight(sized, space), { now: true });
      },
      drop: (files, x, y) => {
        if (fresh()) void addFiles(files, { x, y });
        else if (sideWorks()) void addWorks(files);
        else toast('Pick a project in the sidebar to add a card for it here.');
      },
      key: keys,
      navigate: open,
      idle: () => void refresh(),
    },
    data === 'home' ? GALLERY : CASE_STUDY,
  );
  try {
    const stored = slug ? await api.project(slug) : data ? await api.data(data) : undefined;
    if (load !== loads) return;
    if (stored !== undefined) {
      let session = sessions.get(path);
      const same = session && JSON.stringify(session.present.doc) === JSON.stringify(stored);
      if (!session || (!same && !unsaved)) {
        session = new History<Snapshot>({ doc: stored, selected: undefined });
        sessions.set(path, session);
      }
      steps = session;
    }
  } catch (error) {
    told(error);
  }
  show();
}
frame.addEventListener('load', () => void bind());
window.addEventListener('popstate', () => {
  const to = decodeURI(location.pathname.slice(SHELL.length)) || '/home/';
  if (to !== path) frame.src = to + (mode === 'edit' ? '?edit' : '');
});

// Adding and changing things.
function fresh(): ProjectDoc | undefined {
  return slug && steps ? (steps.present.doc as ProjectDoc) : undefined;
}

/** The gallery's document, when the gallery is the page in the frame. */
function gallery(): HomeDoc | undefined {
  return data === 'home' && steps ? (steps.present.doc as HomeDoc) : undefined;
}

/** The side works' document, when they are the page in the frame. */
function sideWorks(): WorksDoc | undefined {
  return data === 'works' && steps ? (steps.present.doc as WorksDoc) : undefined;
}

/** Where a new thing of this size goes: about a point, or the middle of the window. */
function boxAt(width: number, height: number, at?: { x: number; y: number }): Box {
  const doc = fresh();
  if ((space !== 'desktop' && doc) || !page) {
    // Added from the phone's layout: under everything on the desktop's.
    const lowest = Math.max(0, ...(doc?.panels ?? []).map((item) => item.frame[1] + item.frame[3]));
    return [Math.round((1024 - width) / 2), Math.round(lowest + 40), width, height];
  }
  const middle = at ?? page.centre();
  const x = Math.min(1024 - width, Math.max(0, Math.round(middle.x - width / 2)));
  return [x, Math.max(0, Math.round(middle.y - height / 2)), width, height];
}

function add(item: PanelDoc, options: { type?: boolean } = {}) {
  const doc = fresh();
  if (!doc) return;
  const added = addPanel(doc, item);
  if (options.type) typeInto = added.index;
  change(added.doc, { select: added.index, now: true });
}

function addText() {
  const [x, y] = boxAt(480, 45);
  add(newCopy(x, y), { type: true });
}

function highlight(index: number, on: boolean) {
  if (page?.emphasise(on)) return;
  if (on) {
    toast('Select the words to highlight first: double-click the text, then drag over them.');
    return;
  }
  // No words are selected: every highlight of the text goes. What was typed is kept first.
  page?.finish();
  const doc = fresh();
  if (doc?.panels[index]?.type === 'copy') {
    change(withoutHighlights(doc, index, space), { now: true });
  }
}

function showOn(index: number, screens: Screens) {
  const doc = fresh();
  const item = doc?.panels[index];
  if (!doc || !item) return;
  const unplaced = screens !== 'desktop' && doc.phoneLayout !== undefined && !item.phoneFrame;
  // On the phone's canvas it goes where the window is; from the desktop's, where its turn is.
  const middle = space === 'phone' ? page?.centre().y : undefined;
  change(withScreens(doc, index, screens, middle), { now: true });
  if (unplaced && space === 'desktop') {
    toast('It has a place on phones now. Switch to Phone to move it where it belongs.');
  }
}

async function addFiles(files: readonly File[], at?: { x: number; y: number }) {
  if (!slug || !fresh()) return;
  let offset = 0;
  for (const file of files) {
    toast(`Adding ${file.name}…`);
    try {
      const placed = await place(file, slug);
      const width = Math.min(640, Math.max(160, Math.round(placed.width / 2)));
      const height = Math.max(8, Math.round((width * placed.height) / placed.width));
      const box = boxAt(width, height, at ? { x: at.x + offset, y: at.y + offset } : undefined);
      await changed();
      add(panelFor(placed, box));
      if (placed.kind === 'film') {
        toast(
          'Added as a film: it is longer than a clip that loops. The sidebar can make it a clip.',
        );
      }
      offset += 24;
    } catch (error) {
      told(error);
    }
  }
}

/** The panel that shows a file that has been filed. */
function panelFor(placed: Placed, box: Box): PanelDoc {
  if (placed.kind === 'image') return newImage(placed.path, box);
  if (placed.kind === 'clip') return newClip(placed.path, placed.poster, box);
  return newFilm(
    {
      src: placed.path,
      ...(placed.poster ? { poster: placed.poster } : {}),
      ...(placed.duration ? { duration: placed.duration } : {}),
    },
    box,
  );
}

/** A film from a video file: it plays on the page itself, with its controls. */
async function addFilmFile(file: File) {
  if (!slug || !fresh()) return;
  toast(`Adding ${file.name}…`);
  try {
    const placed = await place(file, slug, 'film');
    if (placed.kind === 'image') {
      toast('Choose a video file for a film.', true);
      return;
    }
    const height = Math.max(8, Math.round((640 * placed.height) / placed.width));
    await changed();
    add(panelFor(placed, boxAt(640, height)));
  } catch (error) {
    told(error);
  }
}

/**
 * Gives a film its own video file: it then plays from the site, not from Vimeo. A film
 * whose file was expected under a name (MEDIA.md) is filed under that name.
 */
async function uploadFilm(index: number, file: File) {
  const item = fresh()?.panels[index];
  if (!slug || item?.type !== 'film') return;
  toast(`Adding ${file.name}…`);
  try {
    const kept = item.src?.split('/').pop();
    const placed = await placeVideo(
      file,
      slug,
      'film',
      page?.hasFilmFile(index) ? file.name : kept,
    );
    await changed();
    const doc = fresh();
    if (!doc) return;
    change(
      withPanel(doc, index, (old) => {
        let next = withKey(old, 'src', placed.path);
        next = withKey(next, 'duration', placed.duration);
        // Where the old file came from is not where this one did.
        next = withKey(next, 'sourceUrl', undefined);
        return 'poster' in old ? next : withKey(next, 'poster', placed.poster);
      }),
      { now: true },
    );
    toast('The film now plays from its own file.');
  } catch (error) {
    told(error);
  }
}

/** Makes a clip a film, or a film with a file of its own a clip. */
async function convert(index: number) {
  const item = fresh()?.panels[index];
  if (!slug || (item?.type !== 'clip' && item?.type !== 'film') || !item.src) return;
  try {
    const src = await api.refile(slug, item.src, item.type === 'clip' ? 'film' : 'clip');
    await changed();
    const doc = fresh();
    if (doc)
      change(
        withPanel(doc, index, (old) => converted(old, src)),
        { now: true },
      );
  } catch (error) {
    told(error);
  }
}

/** Files pictures, one after another, and gives their paths. What is not a picture is left out. */
async function pictures(files: readonly File[]): Promise<string[]> {
  const paths: string[] = [];
  if (!slug) return paths;
  for (const file of files) {
    toast(`Adding ${file.name}…`);
    try {
      const placed = await place(file, slug);
      if (placed.kind === 'image') paths.push(placed.path);
    } catch (error) {
      told(error);
    }
  }
  if (paths.length > 0) await changed();
  return paths;
}

/** A slideshow of the chosen pictures, in the frame of the first. */
async function addSlideshow(files: readonly File[]) {
  const images = await pictures(files);
  if (images.length > 0) add(newSlides(images, boxAt(640, 400)));
}

/** More pictures for a slideshow. */
async function addSlides(index: number, files: readonly File[]) {
  const images = await pictures(files);
  const doc = fresh();
  const item = doc?.panels[index];
  if (!doc || item?.type !== 'slides' || images.length === 0) return;
  change(withField(doc, index, 'images', [...item.images, ...images]), { now: true });
}

/** How far into its picture a panel's crop is, where the page can tell. */
function zoom(index: number): number | undefined {
  const measured = page?.measure(index);
  return measured ? zoomOf(measured.crop, measured.frame, measured.picture) : undefined;
}

function setZoom(index: number, value: number) {
  const measured = page?.measure(index);
  const doc = fresh();
  if (!measured || !doc) return;
  const crop = withZoom(measured.crop, value, measured.frame, measured.picture);
  const field = space === 'phone' ? 'phoneCrop' : 'crop';
  const whole = field === 'crop' && plain(crop, measured.frame, measured.picture);
  change(withField(doc, index, field, whole ? undefined : crop), { key: `zoom:${index}` });
}

function addFilm(link: string) {
  const id = vimeoId(link);
  if (!id) {
    toast('That is not a Vimeo link or number.', true);
    return;
  }
  add(newFilm({ vimeo: id }, boxAt(640, 360)));
}

async function replaceMedia(index: number, file: File) {
  const item = fresh()?.panels[index];
  if (!slug || !item || (item.type !== 'image' && item.type !== 'clip')) return;
  toast(`Adding ${file.name}…`);
  try {
    const placed = await place(file, slug, item.type === 'clip' ? 'clip' : undefined);
    if (placed.kind !== item.type) {
      toast(
        item.type === 'image' ? 'Choose a picture for a picture.' : 'Choose a video for a clip.',
        true,
      );
      return;
    }
    await changed();
    const doc = fresh();
    if (!doc) return;
    // What was said of the old picture (its crop, its phone version) is not true of the new.
    change(
      withPanel(doc, index, (old) => {
        let next: PanelDoc = { ...old, src: placed.path } as PanelDoc;
        for (const key of ['crop', 'phoneCrop', 'phoneSrc', 'phonePoster']) {
          next = withKey(next, key, undefined);
        }
        return old.type === 'clip' ? withKey(next, 'poster', placed.poster) : next;
      }),
      { now: true },
    );
  } catch (error) {
    told(error);
  }
}

async function replacePoster(index: number, file: File) {
  const item = fresh()?.panels[index];
  if (!slug || !item || (item.type !== 'film' && item.type !== 'clip')) return;
  try {
    const poster = await placePoster(file, slug);
    await changed();
    const doc = fresh();
    if (doc) change(withField(doc, index, 'poster', poster), { now: true });
  } catch (error) {
    told(error);
  }
}

function remove(index: number) {
  const home = gallery();
  if (home) {
    if (home.featured.length < 2) toast('The gallery keeps its last card.', true);
    else change(withoutCard(home, index), { select: undefined, now: true });
  }
  const doc = fresh();
  if (doc) change(removePanel(doc, index), { select: undefined, now: true });
}

function duplicate(index: number) {
  const doc = fresh();
  if (!doc) return;
  const made = duplicatePanel(doc, index);
  change(made.doc, { select: made.index, now: true });
}

function nudge(index: number, dx: number, dy: number) {
  const home = gallery();
  const card = home?.featured[index];
  if (home && card) {
    const [x, y, w, h] = space === 'desktop' ? card.frame : card.phoneFrame;
    change(withCardFrame(home, index, [x + dx, y + dy, w, h], space), { key: `nudge:${index}` });
    return;
  }
  const doc = fresh();
  const item = doc?.panels[index];
  const box = item ? frameOf(item, space) : undefined;
  if (!doc || !box || !placeable(doc, space)) return;
  const moved: Box = [box[0] + dx, box[1] + dy, box[2], box[3]];
  change(fitHeight(withFrame(doc, index, moved, space), space), { key: `nudge:${index}` });
}

// The gallery's cards and rows.
async function addCard(project: string, file: File) {
  const home = gallery();
  if (!home) return;
  toast(`Adding ${file.name}…`);
  try {
    const placed = await placeVideo(file, project, 'preview');
    if (!placed.poster) throw new Error('This browser could not make the card’s poster.');
    const title = projects.find((entry) => entry.slug === project)?.title ?? project;
    await changed();
    const added = addGalleryCard(gallery() ?? home, {
      project,
      title,
      src: placed.path,
      poster: placed.poster,
    });
    change(added.doc, { select: added.index, now: true });
  } catch (error) {
    told(error);
  }
}

async function replaceCardVideo(index: number, file: File) {
  const card = gallery()?.featured[index];
  if (!card) return;
  toast(`Adding ${file.name}…`);
  try {
    const placed = await placeVideo(file, card.project, 'preview');
    await changed();
    const home = gallery();
    if (!home) return;
    change(
      withCard(home, index, (old) => ({
        ...old,
        src: placed.path,
        poster: placed.poster ?? old.poster,
      })),
      { now: true },
    );
  } catch (error) {
    told(error);
  }
}

async function replaceCardPoster(index: number, file: File) {
  const card = gallery()?.featured[index];
  if (!card) return;
  try {
    const poster = await placePoster(file, card.project);
    await changed();
    const home = gallery();
    if (home)
      change(
        withCard(home, index, (old) => ({ ...old, poster })),
        { now: true },
      );
  } catch (error) {
    told(error);
  }
}

async function addArchiveRow(project: string, file: File) {
  try {
    const poster = await placePoster(file, project);
    const title = projects.find((entry) => entry.slug === project)?.title ?? project;
    await changed();
    const home = gallery();
    if (home) change(addRow(home, { project, title, poster }), { now: true });
  } catch (error) {
    told(error);
  }
}

// The side works: each file dropped or chosen is one, named after it for a start.
async function addWorks(files: readonly File[]) {
  for (const file of files) {
    if (!sideWorks()) return;
    toast(`Adding ${file.name}…`);
    try {
      const { path: src, poster } = await place(file, SIDE_WORKS, 'clip');
      await changed();
      const doc = sideWorks();
      if (!doc) return;
      const work = { src, ...(poster ? { poster } : {}), title: nameFrom(file.name) };
      change(addWork(doc, work), { now: true });
    } catch (error) {
      told(error);
    }
  }
}

async function replaceWork(index: number, file: File) {
  toast(`Adding ${file.name}…`);
  try {
    const { path: src, poster } = await place(file, SIDE_WORKS, 'clip');
    await changed();
    const doc = sideWorks();
    if (!doc) return;
    change(
      withWork(doc, index, (work) => refiled(work, { src, ...(poster ? { poster } : {}) })),
      { now: true },
    );
  } catch (error) {
    told(error);
  }
}

/** Puts a project somewhere else on the site: its card or row is made, or set aside. */
async function stand(project: string, to: Standing) {
  const title = projects.find((entry) => entry.slug === project)?.title ?? project;
  try {
    const before = gallery();
    if (!before) return;
    // One that never was in the gallery is shown by a picture of its page.
    const face = faceIn(before, project) ?? faceOf(await api.project(project));
    const home = gallery();
    if (home)
      change(stood(home, { slug: project, title }, to, face), { select: undefined, now: true });
  } catch (error) {
    side.render();
    told(error);
  }
}

// Pages.
async function createPage(title: string) {
  let made = slugFrom(title);
  if (!slugOk(made)) made = `page-${projects.length + 1}`;
  const taken = new Set(projects.map((project) => project.slug));
  for (let count = 2; taken.has(made); count++) made = `${slugFrom(title)}-${count}`;
  await flush();
  const settled = changed();
  await api.create(made, title);
  await settled;
  await loadProjects();
  open(`/${made}/`);
}

async function removePage(gone: string) {
  try {
    await flush();
    await api.remove(gone);
    sessions.delete(`/${gone}/`);
    await loadProjects();
    if (slug === gone) open('/home/');
    else side.render();
    toast('The page is in the trash (.editor/trash). It leaves the site when you publish.');
  } catch (error) {
    told(error);
  }
}

async function movePage(moved: string, by: -1 | 1) {
  const order = projects.map((project) => project.slug);
  const from = order.indexOf(moved);
  const to = from + by;
  if (from < 0 || to < 0 || to >= order.length) return;
  order.splice(from, 1);
  order.splice(to, 0, moved);
  try {
    await flush();
    await api.reorder(order);
    // The order is in each page's file: the one in the frame is read again.
    sessions.clear();
    await loadProjects();
    if (slug) {
      const doc = await api.project(slug);
      steps = new History<Snapshot>({ doc, selected: undefined });
      sessions.set(path, steps);
    }
    show();
  } catch (error) {
    told(error);
  }
}

const app: App = {
  get projects() {
    return projects;
  },
  get path() {
    return path;
  },
  get slug() {
    return slug;
  },
  get doc() {
    return fresh();
  },
  get selected() {
    return steps?.present.selected;
  },
  get space() {
    return space;
  },
  get canUndo() {
    return steps?.canUndo ?? false;
  },
  get canRedo() {
    return steps?.canRedo ?? false;
  },
  get data() {
    return data && steps ? { name: data, value: steps.present.doc } : undefined;
  },
  background,
  get comments() {
    return comments.open;
  },
  addCard,
  replaceCardVideo,
  replaceCardPoster,
  addArchiveRow,
  stand,
  addWorks,
  replaceWork,
  change,
  select,
  undo: () => step(true),
  redo: () => step(false),
  open,
  setSpace,
  preview: () => {
    comments.toggleList(false);
    setMode('preview');
  },
  comment: () => {
    comments.toggleList(true);
    setMode('preview');
  },
  effects: () => {
    setMode('preview');
    effects.toggle(true);
  },
  addText,
  addFiles: (files) => addFiles(files),
  addSlideshow,
  addSlides,
  zoom,
  setZoom,
  cropPicture: (index) => page?.pan(index),
  addFilm,
  addFilmFile,
  uploadFilm,
  convert,
  hasFilmFile: (index) => page?.hasFilmFile(index) ?? false,
  replaceMedia,
  replacePoster,
  remove,
  duplicate,
  restack: (index, to) => {
    const doc = fresh();
    if (doc) change(restack(doc, index, to));
  },
  editText: (index) => page?.edit(index),
  highlight,
  showOn,
  createPage,
  removePage,
  movePage,
  toast,
  settle: async () => {
    await Promise.all([flush(), background.settle()]);
  },
};

const side = createSide(app);

/** The keys, from the editor's own window and from the framed page alike. */
function keys(event: KeyboardEvent) {
  // A held frame has the keys to itself; and C holds one.
  if (comments.keys(event)) return;
  const command = event.metaKey || event.ctrlKey;
  const key = event.key.toLowerCase();
  if (command && key === 'e') {
    event.preventDefault();
    setMode(mode === 'edit' ? 'preview' : 'edit');
    return;
  }
  if (mode !== 'edit' || typing(event.target) || !steps) return;
  const selected = steps.present.selected;
  const handled = () => event.preventDefault();
  if (command && key === 'z') {
    handled();
    step(!event.shiftKey);
  } else if (command && key === 'y') {
    handled();
    step(false);
  } else if (command && key === 'v' && copied) {
    handled();
    const [x, y, w, h] = copied.frame;
    add({ ...structuredClone(copied), frame: [x + 20, y + 20, w, h] });
  } else if (selected === undefined) {
    return;
  } else if (command && key === 'c') {
    copied = fresh()?.panels[selected];
  } else if (command && key === 'd') {
    handled();
    duplicate(selected);
  } else if (key === 'backspace' || key === 'delete') {
    handled();
    remove(selected);
  } else if (key === 'escape') {
    select(undefined);
  } else if (key === 'enter') {
    handled();
    page?.edit(selected);
  } else if (key === ']' || key === '[') {
    handled();
    app.restack(selected, key === ']' ? 'forward' : 'backward');
  } else if (key.startsWith('arrow')) {
    handled();
    const by = event.shiftKey ? 10 : 1;
    const dx = key === 'arrowleft' ? -by : key === 'arrowright' ? by : 0;
    const dy = key === 'arrowup' ? -by : key === 'arrowdown' ? by : 0;
    nudge(selected, dx, dy);
  }
}
document.addEventListener('keydown', keys);

// A file let go outside the page must not take the editor's place in the window.
for (const type of ['dragover', 'drop'] as const) {
  window.addEventListener(type, (event) => event.preventDefault());
}
window.addEventListener('beforeunload', (event) => {
  if (unsaved || saving || effects.unsaved || background.unsaved || comments.holding)
    event.preventDefault();
});

document.body.dataset.mode = mode;
document.body.dataset.space = space;
stage.append(...comments.parts);
document.body.append(stage, side.element, effects.element, comments.list, floaters, toasts);
side.status('saved');

void loadProjects()
  .catch(told)
  .then(() => {
    frame.src = path + '?edit';
    side.render();
  });
