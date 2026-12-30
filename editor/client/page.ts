/**
 * The page in the editor's frame: the site's own page, at rest (`?edit`), with the
 * editor's marks drawn over it. Nothing here keeps the document; it shows the one it is
 * given (`show`), reports what the pointer and the keys ask for, and brings the page's
 * HTML up to date from the server after a save (`refresh`).
 */
import {
  cropStyle,
  desktopCqw,
  frameStyle,
  phoneCqw,
  phoneFrameStyle,
} from '../../src/lib/layout.ts';
import { fitCrop, panned, plain } from '../lib/crop.ts';
import {
  angleOf,
  CANVAS,
  frameOf,
  heightOf,
  placeable,
  wordingOf,
  type ProjectDoc,
  type Space,
} from '../lib/document.ts';
import {
  angleTo,
  holdsTurned,
  move,
  resize,
  resizeTurned,
  round,
  snapMove,
  snapResize,
  tidyAngle,
  type Box,
  type Guide,
  type Handle,
} from '../lib/geometry.ts';
import { tidyParagraphs, toMarkup, type Run } from '../lib/markup.ts';
import { h } from './dom.ts';
import overlayCss from './overlay.css?inline';

/** How near a line a dragged box is brought onto it, in screen pixels. */
const SNAP_PX = 6;
/** How far the pointer goes before a press is a drag. */
const DRAG_PX = 3;

const HANDLES: readonly Handle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

/** The steps a panel is turned in while Shift is held, in degrees. */
const TURN_STEP = 15;

/** What highlights words in a text that is being typed: the page's own, and a browser's. */
const MARKS = 'em, i, b, strong';

/** The page at rest shows no motion of its own, and nothing that only a script hides. */
const AT_REST = `
  html[data-still] *, html[data-still] *::before, html[data-still] *::after {
    animation: none !important;
    transition: none !important;
  }
  html[data-still] { scroll-behavior: auto !important; }
  html[data-still] :is(.scroll-cue, .wash-runway, .gate-bar, .page-edge) { display: none !important; }
  html[data-still] [contenteditable] { outline: none; cursor: text; }
`;

/** Where a kind of page keeps what the editor places: selectors, and names of its own. */
export interface PageLayout {
  /** The canvas: what the panels are placed on. */
  root: string;
  /** The panels, in the order of the document's. */
  items: string;
  /** The thin lines across the canvas. */
  rules: string;
  /** How many levels under `main` the panels are: `refresh` compares that deep. */
  depth: number;
  /** The custom properties that hold the canvas's height, on desktop and on phones. */
  height: readonly [string, string];
  /** Whether a phone's canvas ends where it is told to, not where its panels do. */
  phoneEnd: boolean;
  /** Whether what is placed here can be turned about its middle (`angle`, `phoneAngle`). */
  turns: boolean;
}

/** A case study (src/pages/[slug].astro). */
export const CASE_STUDY: PageLayout = {
  root: 'article.case-composition',
  items: '.case-panels > .panel',
  rules: '.case-panels > .ruled-line:not(.carried)',
  depth: 3,
  height: ['--page-height', '--phone-page-height'],
  phoneEnd: true,
  turns: true,
};

/** The home gallery (src/components/Home.astro): its featured cards. */
export const GALLERY: PageLayout = {
  root: '.home-composition',
  items: '.featured-work > .project-card',
  rules: '.featured-work > .ruled-line:not(.carried)',
  depth: 4,
  height: ['--gallery-height', '--phone-gallery-height'],
  phoneEnd: false,
  turns: false,
};

export interface PageEvents {
  select(index: number | undefined): void;
  /** A panel was moved or sized. */
  frame(index: number, box: Box, crop?: { field: CropField; crop: Box }): void;
  /** A panel was turned about its middle: to this many degrees, clockwise. */
  angle(index: number, degrees: number): void;
  /** A picture was dragged inside its frame. Undefined: it shows what the frame shows by itself. */
  crop(index: number, field: CropField, crop: Box | undefined): void;
  /** A panel was dragged to another place in the phone's column: before `before`, or to its end. */
  order(index: number, before: number | undefined): void;
  /** The page's end was dragged. */
  height(units: number): void;
  /** A text was edited: its paragraphs, and how tall it now stands, in units. */
  text(
    index: number,
    field: 'paragraphs' | 'phoneParagraphs',
    paragraphs: string[],
    height: number,
  ): void;
  /** Files were dropped at a place on the canvas, in units. */
  drop(files: File[], x: number, y: number): void;
  key(event: KeyboardEvent): void;
  /** A link was followed on a page the editor does not edit. */
  navigate(path: string): void;
  /** A drag or a text edit has ended. */
  idle(): void;
}

/** Which of a picture's two crops: the desktop's, or the phone's own. */
export type CropField = 'crop' | 'phoneCrop';

type Gesture =
  | { kind: 'move'; index: number; start: Box; x: number; y: number; moved: boolean; box: Box }
  | { kind: 'size'; index: number; start: Box; x: number; y: number; handle: Handle; box: Box }
  /** `x`, `y`: the panel's middle on the page. `from`: where the pointer took the handle from it. */
  | {
      kind: 'turn';
      index: number;
      start: number;
      from: number;
      x: number;
      y: number;
      angle: number;
    }
  | { kind: 'end'; start: number; y: number; height: number }
  | { kind: 'pan'; index: number; start: Box; x: number; y: number; crop: Box; moved: boolean }
  | { kind: 'order'; index: number; y: number; before: number | undefined; moved: boolean };

interface Editing {
  index: number;
  target: HTMLElement;
  field: 'paragraphs' | 'phoneParagraphs';
  before: string;
  stop: () => void;
}

export class Page {
  readonly doc: Document;
  readonly win: Window;
  /** The case study's canvas, if this page is one. */
  article: HTMLElement | null = null;
  panels: HTMLElement[] = [];
  private rules: HTMLElement[] = [];
  private project: ProjectDoc | undefined;
  private space: Space = 'desktop';
  private selected: number | undefined;
  private hovered: number | undefined;
  private gesture: Gesture | undefined;
  private editing: Editing | undefined;
  /** The picture that is being moved inside its frame, after a double click. */
  private panning: number | undefined;
  /** How far under its own top a phone's page starts its canvas, in pixels (see `readShift`). */
  private shift = 0;
  /** The HTML the server last gave for an element's inside: what `refresh` compares with. */
  private served = new WeakMap<Element, string>();

  private readonly events: PageEvents;
  private readonly at: PageLayout;
  private readonly catcher: HTMLElement;
  private readonly hoverBox: HTMLElement;
  private readonly selection: HTMLElement;
  private readonly size: HTMLElement;
  private readonly turner: HTMLElement;
  private readonly guides: HTMLElement;
  private readonly end: HTMLElement;

  constructor(doc: Document, win: Window, events: PageEvents, layout: PageLayout = CASE_STUDY) {
    this.doc = doc;
    this.win = win;
    this.events = events;
    this.at = layout;
    const make = <K extends keyof HTMLElementTagNameMap>(tag: K, name: string) => {
      const element = doc.createElement(tag);
      element.className = name;
      return element;
    };

    doc.head.append(h('style', { textContent: AT_REST }, [], doc));
    const host = make('div', '');
    host.dataset.editOverlay = '';
    host.style.cssText =
      'position:absolute;left:0;top:0;width:100%;height:0;z-index:2147483647;pointer-events:none';
    const root = host.attachShadow({ mode: 'open' });
    this.catcher = make('div', 'catch');
    this.hoverBox = make('div', 'box hover');
    this.selection = make('div', 'box selection');
    this.size = make('div', 'size');
    this.turner = make('div', 'turn');
    this.turner.addEventListener('pointerdown', (event) => this.spin(event));
    this.guides = make('div', '');
    this.end = make('div', 'end');
    this.end.append(h('span', { textContent: 'Page end' }, [], doc));
    this.selection.append(
      ...HANDLES.map((handle) => {
        const grip = make('div', 'handle');
        grip.dataset.handle = handle;
        grip.addEventListener('pointerdown', (event) => this.grab(event, handle));
        return grip;
      }),
      this.turner,
      this.size,
    );
    root.append(
      h('style', { textContent: overlayCss }, [], doc),
      this.catcher,
      this.end,
      this.guides,
      this.hoverBox,
      this.selection,
    );
    doc.documentElement.append(host);

    this.collect();
    const main = doc.querySelector('main');
    if (main) this.seed(main, this.at.depth);
    const footer = doc.querySelector('.page-footer');
    if (footer) this.seed(footer, 0);
    this.decorate();

    this.catcher.addEventListener('pointerdown', (event) => this.press(event));
    this.catcher.addEventListener('pointermove', (event) => this.pointer(event));
    this.catcher.addEventListener('pointerleave', () => this.hover(undefined));
    this.catcher.addEventListener('dblclick', (event) => {
      const index = this.hit(event.pageX, event.pageY);
      if (index === undefined) return;
      if (this.project?.panels[index]?.type === 'image') this.pan(index);
      else this.edit(index, event);
    });
    this.end.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || !this.project) return;
      const height = heightOf(this.project, this.space);
      this.gesture = { kind: 'end', start: height, y: event.pageY, height };
      this.follow(this.end, event);
    });
    for (const type of ['dragenter', 'dragover'] as const) {
      this.catcher.addEventListener(type, (event) => {
        if (!event.dataTransfer?.types.includes('Files')) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'copy';
        this.catcher.classList.add('dropping');
      });
    }
    this.catcher.addEventListener('dragleave', () => this.catcher.classList.remove('dropping'));
    this.catcher.addEventListener('drop', (event) => {
      event.preventDefault();
      this.catcher.classList.remove('dropping');
      const files = [...(event.dataTransfer?.files ?? [])];
      const { left, top, unit } = this.origin();
      if (files.length > 0) {
        this.events.drop(files, (event.pageX - left) / unit, (event.pageY - top) / unit);
      }
    });
    doc.addEventListener('keydown', (event) => {
      if (this.editing) return;
      if (this.panning !== undefined && (event.key === 'Escape' || event.key === 'Enter')) {
        event.preventDefault();
        this.pan(undefined);
      } else this.events.key(event);
    });
    // A page the editor does not edit can still be walked through: its links lead on.
    doc.addEventListener(
      'click',
      (event) => {
        const link = (event.target as Element | null)?.closest('a[href]');
        const href = link?.getAttribute('href');
        if (!href) return;
        event.preventDefault();
        const to = new URL(href, doc.baseURI);
        if (to.origin === win.location.origin) this.events.navigate(to.pathname);
      },
      true,
    );
    const resized = () => {
      this.readShift();
      this.layout();
    };
    new ResizeObserver(resized).observe(doc.body);
    win.addEventListener('resize', resized);
    resized();
  }

  /** Whether the page plays a film from a file of its own, not from Vimeo. */
  hasFilmFile(index: number): boolean {
    return this.panels[index]?.querySelector('video.local-film') != null;
  }

  /** Whether a drag or a text edit is under way: the page must not be replaced meanwhile. */
  get busy(): boolean {
    return this.gesture !== undefined || this.editing !== undefined;
  }

  /** Which crop the layout on show uses. */
  private get cropField(): CropField {
    return this.space === 'phone' ? 'phoneCrop' : 'crop';
  }

  /**
   * A picture panel as the page shows it: the proportions of its frame and of the
   * picture itself (width over height), and the crop in use.
   */
  measure(index: number): { frame: number; picture: number; crop: Box | undefined } | undefined {
    const item = this.project?.panels[index];
    const art = this.panels[index]?.querySelector<HTMLElement>('.artwork');
    const image = art?.querySelector('img');
    if (item?.type !== 'image' || !art || !image) return undefined;
    const box = art.getBoundingClientRect();
    const width = image.naturalWidth || Number(image.getAttribute('width'));
    const height = image.naturalHeight || Number(image.getAttribute('height'));
    if (!box.width || !box.height || !width || !height) return undefined;
    const crop = this.space === 'phone' ? (item.phoneCrop ?? item.crop) : item.crop;
    return { frame: box.width / box.height, picture: width / height, crop };
  }

  /** Shows a crop on the page, without changing the document. */
  private showCrop(index: number, crop: Box) {
    const art = this.panels[index]?.querySelector<HTMLElement>('.artwork');
    if (!art) return;
    art.classList.add(this.space === 'phone' ? 'phone-cropped' : 'cropped');
    const values = cropStyle([...crop], this.space === 'phone' ? 'phone-' : '');
    for (const [name, value] of Object.entries(values)) art.style.setProperty(name, value);
  }

  /** Lets a picture be dragged inside its frame, or ends that. */
  pan(index: number | undefined) {
    if (index !== undefined && !this.measure(index)) return;
    this.panning = index;
    if (index !== undefined && this.selected !== index) {
      this.selected = index;
      this.events.select(index);
    }
    this.layout();
  }

  private collect() {
    this.article = this.doc.querySelector<HTMLElement>(this.at.root);
    this.panels = [...this.doc.querySelectorAll<HTMLElement>(this.at.items)];
    this.rules = [...this.doc.querySelectorAll<HTMLElement>(this.at.rules)];
  }

  private seed(element: Element, depth: number) {
    this.served.set(element, element.innerHTML);
    if (depth > 0) for (const child of element.children) this.seed(child, depth - 1);
  }

  /** A clip without a poster shows nothing until its script loads it: show its first frame. */
  private decorate() {
    for (const video of this.doc.querySelectorAll<HTMLVideoElement>('.clip video[data-src]')) {
      if (video.closest('.clip')?.querySelector('picture') || video.getAttribute('src')) continue;
      video.preload = 'metadata';
      video.src = video.dataset.src ?? '';
    }
  }

  /**
   * Reads how far down a phone's page puts what is placed on its canvas: under the
   * heading, by `--phone-shift` (case-study.css). The styles work that length out, so it
   * is measured, on something placed by it for the moment.
   */
  private readShift() {
    const article = this.article;
    if (!article) return;
    const probe = this.doc.createElement('div');
    probe.style.cssText =
      'position:absolute;left:0;top:var(--phone-shift,0px);width:0;height:0;visibility:hidden';
    article.append(probe);
    this.shift = probe.getBoundingClientRect().top - article.getBoundingClientRect().top;
    probe.remove();
  }

  /** Where the canvas starts on the page, and how many pixels a unit is. */
  origin() {
    const box = this.article?.getBoundingClientRect();
    if (!box) return { left: 0, top: 0, unit: 1 };
    return {
      left: box.left + this.win.scrollX,
      top: box.top + this.win.scrollY + this.shift,
      unit: box.width / CANVAS[this.space] || 1,
    };
  }

  /** The middle of what the window shows of the canvas, in units. */
  centre(): { x: number; y: number } {
    const { top, unit } = this.origin();
    return {
      x: CANVAS[this.space] / 2,
      y: Math.max(40, (this.win.scrollY + this.win.innerHeight / 2 - top) / unit),
    };
  }

  private get canPlace(): boolean {
    return this.project !== undefined && placeable(this.project, this.space);
  }

  private boxOf(index: number): Box | undefined {
    const item = this.project?.panels[index];
    return item ? frameOf(item, this.space) : undefined;
  }

  /** A panel's box as the page shows it: its text may stand taller than its frame says. */
  private shown(index: number): DOMRect | undefined {
    const element = this.panels[index];
    if (!element) return undefined;
    const box = element.getBoundingClientRect();
    return box.width > 0 && box.height > 0 ? box : undefined;
  }

  /** How far a panel stands turned on the page: also while it is being turned. */
  private turnOf(index: number): number {
    if (this.gesture?.kind === 'turn' && this.gesture.index === index) return this.gesture.angle;
    const item = this.project?.panels[index];
    return item && this.at.turns && this.canPlace ? angleOf(item, this.space) : 0;
  }

  /**
   * A panel as it stands in the window: its own box, and how far that is turned about its
   * middle. Of a turned panel the window reports the upright box around it, which has the
   * same middle; its own measures are the layout's.
   */
  private stands(index: number): Standing | undefined {
    const element = this.panels[index];
    const box = this.shown(index);
    if (!element || !box) return undefined;
    const angle = this.turnOf(index);
    if (!angle) {
      return { left: box.left, top: box.top, width: box.width, height: box.height, angle };
    }
    const style = this.win.getComputedStyle(element);
    const width = Number.parseFloat(style.width) || element.offsetWidth;
    const height = Number.parseFloat(style.height) || element.offsetHeight;
    return {
      left: box.left + (box.width - width) / 2,
      top: box.top + (box.height - height) / 2,
      width,
      height,
      angle,
    };
  }

  /** The topmost panel under a point of the page. `under` picks the next one below it. */
  private hit(pageX: number, pageY: number, under?: number): number | undefined {
    const x = pageX - this.win.scrollX;
    const y = pageY - this.win.scrollY;
    const found: { index: number; layer: number }[] = [];
    this.project?.panels.forEach((item, index) => {
      const at = this.stands(index);
      if (!at || !holdsTurned([at.left, at.top, at.width, at.height], x, y, at.angle)) return;
      const layer = this.space === 'phone' ? (item.phoneLayer ?? item.layer) : item.layer;
      found.push({ index, layer });
    });
    found.sort((a, b) => b.layer - a.layer || b.index - a.index);
    if (under !== undefined) {
      const at = found.findIndex((entry) => entry.index === under);
      if (at >= 0) return found[(at + 1) % found.length]?.index;
    }
    return found[0]?.index;
  }

  /** Shows a document: its panels where it says, the selection round the selected one. */
  show(project: ProjectDoc | undefined, selected: number | undefined, space: Space) {
    this.project = project;
    this.selected = selected;
    this.space = space;
    if (project && this.article && this.panels.length === project.panels.length) {
      project.panels.forEach((item, index) => {
        const element = this.panels[index];
        if (!element) return;
        const set = (values: Record<string, string>) => {
          for (const [name, value] of Object.entries(values))
            element.style.setProperty(name, value);
        };
        set(frameStyle(item.frame));
        const tall = item.type !== 'copy' && item.phoneFullHeight === true;
        element.classList.toggle('phone-full-height', tall);
        if (item.phoneFrame) set(phoneFrameStyle(item.phoneFrame));
        element.classList.toggle('phone-unplaced', !item.phoneFrame);
        if (this.at.turns) {
          element.classList.toggle('turned', Boolean(item.angle));
          this.setAngle(element, item.angle ?? 0, 'desktop');
          this.setAngle(element, item.phoneAngle ?? 0, 'phone');
        }
        set({
          '--layer': String(item.layer),
          '--phone-layer': String(item.phoneLayer ?? item.layer),
          '--phone-aspect': String(item.phoneAspect ?? item.frame[2] / item.frame[3]),
        });
        if (item.type === 'image') {
          const art = element.querySelector<HTMLElement>('.artwork');
          if (art) {
            art.classList.toggle('cropped', Boolean(item.crop));
            art.classList.toggle('phone-cropped', Boolean(item.phoneCrop ?? item.crop));
            const crops = {
              ...cropStyle(item.crop),
              ...cropStyle(item.phoneCrop ?? item.crop, 'phone-'),
            };
            for (const [name, value] of Object.entries(crops)) art.style.setProperty(name, value);
          }
        }
        if (item.type === 'copy') {
          set({
            '--type-size': desktopCqw(item.size ?? 30),
            '--leading': String(item.leading ?? 1.08),
          });
          // A phone's canvas sets the type itself where a panel says nothing.
          const phone = {
            '--phone-type-size': item.phoneSize === undefined ? '' : phoneCqw(item.phoneSize),
            '--phone-leading': item.phoneLeading === undefined ? '' : String(item.phoneLeading),
          };
          for (const [name, value] of Object.entries(phone)) {
            if (value) element.style.setProperty(name, value);
            else element.style.removeProperty(name);
          }
          element.style.textAlign = item.align ?? '';
        }
      });
      this.article.style.setProperty(this.at.height[0], desktopCqw(project.height));
      if (project.phoneLayout) {
        this.article.style.setProperty(this.at.height[1], phoneCqw(project.phoneLayout.height));
      }
      const rules = project.rules ?? [];
      if (rules.length === this.rules.length) {
        this.rules.forEach((rule, index) => (rule.style.top = desktopCqw(rules[index] ?? 0)));
      }
    }
    this.readShift();
    this.layout();
  }

  /** Whether the page shows as many panels as the document has: false between a change and its refresh. */
  get current(): boolean {
    return !this.project || this.panels.length === this.project.panels.length;
  }

  private place(element: HTMLElement, box: Standing) {
    element.style.left = `${box.left + this.win.scrollX}px`;
    element.style.top = `${box.top + this.win.scrollY}px`;
    element.style.width = `${box.width}px`;
    element.style.height = `${box.height}px`;
    element.style.rotate = box.angle ? `${box.angle}deg` : '';
  }

  /** Puts the editor's marks where the page's things are. */
  layout() {
    const editable = this.article !== null && this.project !== undefined;
    this.catcher.hidden = !editable;
    this.catcher.style.height = `${this.doc.body.offsetHeight}px`;
    this.catcher.style.pointerEvents = this.editing ? 'none' : '';

    const chosen = this.selected === undefined ? undefined : this.stands(this.selected);
    this.selection.hidden = !chosen || !editable || !this.current;
    if (chosen && this.selected !== undefined) {
      this.place(this.selection, chosen);
      this.selection.dataset.turns = this.at.turns ? 'yes' : 'no';
      // What the box says of itself stays upright.
      this.size.style.rotate = chosen.angle ? `${-chosen.angle}deg` : '';
      const item = this.project?.panels[this.selected];
      const within = this.editing !== undefined || this.panning === this.selected;
      this.selection.classList.toggle('typing', within);
      this.selection.dataset.handles = !this.canPlace
        ? 'none'
        : item?.type === 'copy'
          ? 'width'
          : 'all';
      const box =
        this.gesture && 'box' in this.gesture ? this.gesture.box : this.boxOf(this.selected);
      const panning = this.panning === this.selected;
      this.size.hidden = !panning && (!this.gesture || !box || this.gesture.kind === 'order');
      if (panning) this.size.textContent = 'Drag the picture · Esc when done';
      else if (this.gesture?.kind === 'turn') this.size.textContent = `${this.gesture.angle}°`;
      else if (box) this.size.textContent = `${Math.round(box[2])} × ${Math.round(box[3])}`;
    }
    const hovered =
      this.hovered === undefined || this.hovered === this.selected || this.gesture
        ? undefined
        : this.stands(this.hovered);
    this.hoverBox.hidden = !hovered || !editable;
    if (hovered) this.place(this.hoverBox, hovered);

    this.end.hidden = !editable || !this.canPlace || (this.space === 'phone' && !this.at.phoneEnd);
    if (this.project && editable) {
      const { top, unit } = this.origin();
      const height =
        this.gesture?.kind === 'end' ? this.gesture.height : heightOf(this.project, this.space);
      this.end.style.top = `${top + height * unit}px`;
    }
  }

  private hover(index: number | undefined) {
    if (this.hovered === index) return;
    this.hovered = index;
    this.layout();
  }

  private draw(guides: readonly Guide[]) {
    const { left, top, unit } = this.origin();
    this.guides.replaceChildren(
      ...guides.map((guide) => {
        const line = h('div', { class: 'guide' }, [], this.doc);
        const from = guide.from * unit;
        const length = (guide.to - guide.from) * unit;
        if (guide.axis === 'x') {
          line.style.cssText = `left:${left + guide.at * unit}px;top:${top + from}px;width:1px;height:${length}px`;
        } else {
          line.style.cssText = `left:${left + from}px;top:${top + guide.at * unit}px;width:${length}px;height:1px`;
        }
        return line;
      }),
    );
  }

  /** Moves a panel on the page, without changing the document: what a drag shows. */
  private setFrame(index: number, box: Box) {
    const element = this.panels[index];
    if (!element) return;
    const values = this.space === 'desktop' ? frameStyle([...box]) : phoneFrameStyle([...box]);
    for (const [name, value] of Object.entries(values)) element.style.setProperty(name, value);
  }

  /** Turns a panel on the page, without changing the document: what a turn shows. */
  private setAngle(element: HTMLElement, degrees: number, space: Space) {
    if (space === 'phone') element.style.setProperty('--phone-angle', `${degrees}deg`);
    else if (degrees) element.style.setProperty('--angle', `${degrees}deg`);
    else element.style.removeProperty('--angle');
    if (space === 'desktop') element.classList.toggle('turned', degrees !== 0);
  }

  private others(index: number): Box[] {
    const boxes: Box[] = [];
    this.project?.panels.forEach((item, at) => {
      const box = frameOf(item, this.space);
      if (at !== index && box && this.shown(at)) boxes.push(box);
    });
    return boxes;
  }

  private get pageBox(): Box {
    return [0, 0, CANVAS[this.space], this.project ? heightOf(this.project, this.space) : 0];
  }

  /** Follows the pointer from `element` until it is let go, wherever it goes. */
  private follow(element: HTMLElement, event: PointerEvent) {
    event.preventDefault();
    event.stopPropagation();
    element.setPointerCapture(event.pointerId);
    const moved = (next: PointerEvent) => this.drag(next);
    const done = () => {
      element.removeEventListener('pointermove', moved);
      element.removeEventListener('pointerup', done);
      element.removeEventListener('pointercancel', done);
      this.release();
    };
    element.addEventListener('pointermove', moved);
    element.addEventListener('pointerup', done);
    element.addEventListener('pointercancel', done);
  }

  private press(event: PointerEvent) {
    if (event.button !== 0 || !this.project) return;
    const cycling = event.metaKey || event.ctrlKey;
    const index = this.hit(event.pageX, event.pageY, cycling ? this.selected : undefined);
    if (index !== this.selected) {
      this.selected = index;
      this.events.select(index);
    }
    if (this.panning !== undefined) {
      const measured = index === this.panning ? this.measure(index) : undefined;
      if (index !== undefined && measured) {
        const start = fitCrop(measured.crop, measured.frame, measured.picture);
        this.gesture = {
          kind: 'pan',
          index,
          start,
          x: event.pageX,
          y: event.pageY,
          crop: start,
          moved: false,
        };
        this.follow(this.catcher, event);
        return;
      }
      this.panning = undefined;
    }
    // In the phone's column a panel is not placed, but it has its turn: drag it to another.
    if (index !== undefined && this.space === 'phone' && !this.canPlace) {
      this.gesture = { kind: 'order', index, y: event.pageY, before: undefined, moved: false };
      this.follow(this.catcher, event);
      return;
    }
    const start = index === undefined ? undefined : this.boxOf(index);
    if (index === undefined || !start || !this.canPlace) {
      this.layout();
      return;
    }
    this.gesture = {
      kind: 'move',
      index,
      start,
      x: event.pageX,
      y: event.pageY,
      moved: false,
      box: start,
    };
    this.follow(this.catcher, event);
  }

  private grab(event: PointerEvent, handle: Handle) {
    const index = this.selected;
    const start = index === undefined ? undefined : this.boxOf(index);
    if (event.button !== 0 || index === undefined || !start || !this.canPlace) return;
    // Running text is as tall as its lines: what the page shows, not what the file says.
    const shown = this.stands(index);
    const tall =
      shown && this.project?.panels[index]?.type === 'copy'
        ? shown.height / this.origin().unit
        : start[3];
    const from: Box = [start[0], start[1], start[2], tall];
    this.gesture = {
      kind: 'size',
      index,
      start: from,
      x: event.pageX,
      y: event.pageY,
      handle,
      box: from,
    };
    this.follow(event.currentTarget as HTMLElement, event);
  }

  /** The round handle was taken: the panel turns about its middle with the pointer. */
  private spin(event: PointerEvent) {
    const index = this.selected;
    const at = index === undefined ? undefined : this.stands(index);
    if (event.button !== 0 || index === undefined || !at || !this.canPlace || !this.at.turns) {
      return;
    }
    const x = at.left + at.width / 2 + this.win.scrollX;
    const y = at.top + at.height / 2 + this.win.scrollY;
    this.gesture = {
      kind: 'turn',
      index,
      start: at.angle,
      from: angleTo(event.pageX - x, event.pageY - y),
      x,
      y,
      angle: at.angle,
    };
    this.follow(this.turner, event);
  }

  private pointer(event: PointerEvent) {
    if (this.gesture) return;
    const index = this.hit(event.pageX, event.pageY);
    this.catcher.classList.toggle(
      'over',
      index !== undefined && index === this.selected && this.canPlace,
    );
    this.hover(index);
  }

  private drag(event: PointerEvent) {
    const gesture = this.gesture;
    if (!gesture) return;
    const { unit } = this.origin();
    const reach = event.altKey ? 0 : SNAP_PX / unit;
    if (gesture.kind === 'end') {
      gesture.height = Math.max(100, Math.round(gesture.start + (event.pageY - gesture.y) / unit));
      const name = this.at.height[this.space === 'desktop' ? 0 : 1];
      const length =
        this.space === 'desktop' ? desktopCqw(gesture.height) : phoneCqw(gesture.height);
      this.article?.style.setProperty(name, length);
      this.layout();
      return;
    }
    if (gesture.kind === 'pan') {
      const art = this.panels[gesture.index]?.querySelector('.artwork')?.getBoundingClientRect();
      if (!art) return;
      gesture.moved = true;
      gesture.crop = panned(
        gesture.start,
        (event.pageX - gesture.x) / art.width,
        (event.pageY - gesture.y) / art.height,
      );
      this.showCrop(gesture.index, gesture.crop);
      return;
    }
    if (gesture.kind === 'order') {
      if (!gesture.moved && Math.abs(event.pageY - gesture.y) < DRAG_PX) return;
      gesture.moved = true;
      this.orderAt(gesture, event.clientY);
      return;
    }
    if (gesture.kind === 'turn') {
      // By as much as the pointer has gone round the middle: Shift in steps, Alt freely.
      const swept = angleTo(event.pageX - gesture.x, event.pageY - gesture.y) - gesture.from;
      const step = event.shiftKey ? TURN_STEP : undefined;
      gesture.angle = tidyAngle(gesture.start + swept, step, event.altKey);
      const element = this.panels[gesture.index];
      if (element) this.setAngle(element, gesture.angle, this.space);
      this.layout();
      return;
    }
    let dx = (event.pageX - gesture.x) / unit;
    let dy = (event.pageY - gesture.y) / unit;
    let guides: Guide[] = [];
    if (gesture.kind === 'move') {
      if (
        !gesture.moved &&
        Math.hypot(event.pageX - gesture.x, event.pageY - gesture.y) < DRAG_PX
      ) {
        return;
      }
      gesture.moved = true;
      // Shift keeps the move along one line.
      if (event.shiftKey) {
        if (Math.abs(dx) >= Math.abs(dy)) dy = 0;
        else dx = 0;
      }
      const moved = move(gesture.start, Math.round(dx), Math.round(dy));
      const snapped = snapMove(moved, this.others(gesture.index), this.pageBox, reach);
      gesture.box = round(snapped.box);
      guides = snapped.guides;
    } else {
      const item = this.project?.panels[gesture.index];
      const corner = gesture.handle.length === 2;
      const mode = item?.type === 'copy' ? 'width' : corner && !event.shiftKey ? 'locked' : 'free';
      const angle = this.turnOf(gesture.index);
      const sized = resize(gesture.start, gesture.handle, Math.round(dx), Math.round(dy), mode);
      if (angle) {
        // Along its own sides; the lines of the page are not a turned box's to be brought onto.
        gesture.box = round(resizeTurned(gesture.start, gesture.handle, dx, dy, angle, mode));
      } else if (mode === 'locked') {
        // Whole units, as near the picture's proportions as they come.
        const width = Math.round(sized[2]);
        const height = Math.max(1, Math.round((width * gesture.start[3]) / gesture.start[2]));
        const west = gesture.handle.includes('w');
        const north = gesture.handle.includes('n');
        gesture.box = [
          west ? Math.round(gesture.start[0] + gesture.start[2] - width) : Math.round(sized[0]),
          north ? Math.round(gesture.start[1] + gesture.start[3] - height) : Math.round(sized[1]),
          width,
          height,
        ];
      } else {
        const snapped = snapResize(
          sized,
          gesture.handle,
          this.others(gesture.index),
          this.pageBox,
          reach,
        );
        gesture.box = round(snapped.box);
        guides = snapped.guides;
      }
    }
    this.setFrame(gesture.index, gesture.box);
    // A cropped picture keeps its proportions while its frame changes shape.
    if (gesture.kind === 'size') {
      const fitted = this.refit(gesture.index, gesture.box);
      if (fitted) this.showCrop(gesture.index, fitted);
    }
    this.draw(guides);
    this.layout();
  }

  /** The crop a picture needs in a frame of another shape, if it has one. */
  private refit(index: number, box: Box): Box | undefined {
    const measured = this.measure(index);
    if (!measured?.crop) return undefined;
    return fitCrop(measured.crop, box[2] / box[3], measured.picture);
  }

  /** Where in the phone's column a dragged panel would go, and a line there. */
  private orderAt(gesture: Extract<Gesture, { kind: 'order' }>, clientY: number) {
    const others: { index: number; box: DOMRect }[] = [];
    this.panels.forEach((_, index) => {
      const box = index === gesture.index ? undefined : this.shown(index);
      if (box) others.push({ index, box });
    });
    others.sort((a, b) => a.box.top - b.box.top);
    const next = others.find((other) => other.box.top + other.box.height / 2 > clientY);
    gesture.before = next?.index;
    const last = others.at(-1);
    const y = next ? next.box.top - 8 : last ? last.box.bottom + 8 : clientY;
    const line = h('div', { class: 'guide' }, [], this.doc);
    line.style.cssText = `left:0;top:${y + this.win.scrollY - 1}px;width:100%;height:3px`;
    this.guides.replaceChildren(line);
  }

  private release() {
    const gesture = this.gesture;
    this.gesture = undefined;
    this.draw([]);
    if (gesture?.kind === 'end') {
      if (gesture.height !== gesture.start) this.events.height(gesture.height);
    } else if (gesture?.kind === 'pan') {
      const measured = this.measure(gesture.index);
      if (gesture.moved && measured) {
        const keep =
          this.space === 'phone' || !plain(gesture.crop, measured.frame, measured.picture);
        this.events.crop(gesture.index, this.cropField, keep ? gesture.crop : undefined);
      }
    } else if (gesture?.kind === 'order') {
      if (gesture.moved) this.events.order(gesture.index, gesture.before);
    } else if (gesture?.kind === 'turn') {
      if (gesture.angle !== gesture.start) this.events.angle(gesture.index, gesture.angle);
    } else if (gesture?.kind === 'move') {
      if (gesture.moved) this.events.frame(gesture.index, gesture.box);
    } else if (gesture) {
      let box = gesture.box;
      const shown = this.stands(gesture.index);
      if (shown && this.project?.panels[gesture.index]?.type === 'copy') {
        box = [box[0], box[1], box[2], Math.round(shown.height / this.origin().unit)];
      }
      const fitted = this.refit(gesture.index, box);
      this.events.frame(
        gesture.index,
        box,
        fitted ? { field: this.cropField, crop: fitted } : undefined,
      );
    }
    this.layout();
    this.events.idle();
  }

  /** Opens a text for typing, where it stands on the page. */
  edit(index: number, at?: { clientX: number; clientY: number }) {
    const item = this.project?.panels[index];
    const element = this.panels[index];
    if (item?.type !== 'copy' || !element || this.editing) return;
    const phone = wordingOf(item, this.space) === 'phoneParagraphs';
    const target = element.querySelector<HTMLElement>(
      phone ? '.project-copy.phone-only' : '.project-copy:not(.phone-only)',
    );
    if (!target) return;
    if (this.selected !== index) {
      this.selected = index;
      this.events.select(index);
    }
    const before = target.innerHTML;
    target.contentEditable = 'true';
    target.focus({ preventScroll: true });
    const selection = this.doc.getSelection();
    const caret = at ? this.doc.caretPositionFromPoint(at.clientX, at.clientY) : null;
    if (caret && target.contains(caret.offsetNode)) {
      selection?.collapse(caret.offsetNode, caret.offset);
    } else selection?.selectAllChildren(target);

    const keys = (event: KeyboardEvent) => {
      const command = event.metaKey || event.ctrlKey;
      if (event.key === 'Escape' || (command && event.key === 'Enter')) {
        event.preventDefault();
        this.finish();
      } else if (command && (event.key === 'i' || event.key === 'b')) {
        event.preventDefault();
        this.emphasise();
      } else if (command && event.key === 'z') {
        // The browser's own undo, of the typing; the editor's waits until the text is left.
        event.stopPropagation();
      }
    };
    const paste = (event: ClipboardEvent) => {
      // Only the words come in: no styles from wherever they were copied.
      event.preventDefault();
      const text = (event.clipboardData?.getData('text/plain') ?? '').replace(/\s*\n\s*/g, ' ');
      const range = selection?.rangeCount ? selection.getRangeAt(0) : undefined;
      if (!range || !text) return;
      range.deleteContents();
      range.insertNode(this.doc.createTextNode(text));
      range.collapse(false);
      this.layout();
    };
    const grown = () => this.layout();
    const outside = (event: PointerEvent) => {
      if (!event.composedPath().includes(target)) this.finish();
    };
    target.addEventListener('keydown', keys);
    target.addEventListener('paste', paste);
    target.addEventListener('input', grown);
    this.doc.addEventListener('pointerdown', outside, true);
    this.editing = {
      index,
      target,
      field: phone ? 'phoneParagraphs' : 'paragraphs',
      before,
      stop: () => {
        target.removeEventListener('keydown', keys);
        target.removeEventListener('paste', paste);
        target.removeEventListener('input', grown);
        this.doc.removeEventListener('pointerdown', outside, true);
      },
    };
    this.layout();
  }

  /**
   * Highlights the words selected in the text that is being typed, or takes the highlight
   * off them: off where all of them have it, on otherwise, unless `on` says which. Only
   * those words change, in however many paragraphs they are, and whatever lies around them.
   *
   * @returns Whether there were words to do it to.
   */
  emphasise(on?: boolean): boolean {
    const target = this.editing?.target;
    const selection = this.doc.getSelection();
    const range = selection?.rangeCount ? selection.getRangeAt(0) : undefined;
    if (!target || !selection || !range || range.collapsed) return false;
    if (!target.contains(range.commonAncestorContainer)) return false;
    const texts = selectedTexts(range, target);
    const first = texts[0];
    const last = texts.at(-1);
    if (!first || !last) return false;
    const mark = (text: Text) => {
      const found = text.parentElement?.closest(MARKS);
      return found && found !== target && target.contains(found) ? found : undefined;
    };
    const to = on ?? !texts.filter((text) => text.data.trim() !== '').every(mark);
    for (const text of texts) {
      if (to) {
        if (mark(text)) continue;
        const em = this.doc.createElement('em');
        text.replaceWith(em);
        em.append(text);
      } else {
        for (let held = mark(text); held; held = mark(text)) lift(text, held);
      }
    }
    // The same words selected again, for the next press.
    const again = this.doc.createRange();
    again.setStartBefore(first);
    again.setEndAfter(last);
    selection.removeAllRanges();
    selection.addRange(again);
    this.layout();
    return true;
  }

  /** Leaves the text that is being typed, and reports what it now says. */
  finish() {
    const editing = this.editing;
    if (!editing) return;
    const { target, index } = editing;
    editing.stop();
    const paragraphs = tidyParagraphs(readParagraphs(target));
    target.removeAttribute('contenteditable');
    this.doc.getSelection()?.removeAllRanges();
    const shown = this.stands(index);
    const height = shown ? Math.round(shown.height / this.origin().unit) : 0;
    const was = tidyParagraphs(
      readParagraphs(Object.assign(this.doc.createElement('div'), { innerHTML: editing.before })),
    );
    this.editing = undefined;
    if (JSON.stringify(was) === JSON.stringify(paragraphs)) target.innerHTML = editing.before;
    else this.events.text(index, editing.field, paragraphs, height);
    this.layout();
    this.events.idle();
  }

  /**
   * Brings the page's HTML up to date with what the server now renders, replacing only
   * what differs: a picture that has not changed is not loaded again.
   */
  async refresh(path: string) {
    const response = await fetch(`${path}?edit`, { cache: 'no-store' });
    if (!response.ok) return;
    const fresh = new DOMParser().parseFromString(await response.text(), 'text/html');
    if (this.busy) return;
    this.doc.title = fresh.title;
    for (const [selector, depth] of [
      ['main', this.at.depth],
      ['.page-footer', 0],
    ] as const) {
      const old = this.doc.querySelector(selector);
      const next = fresh.querySelector(selector);
      if (old && next) this.morph(old, next, depth);
    }
    this.collect();
    this.decorate();
    this.show(this.project, this.selected, this.space);
  }

  private morph(old: Element, fresh: Element, depth: number) {
    // A scene's holder carries what the page's own script said of it (`off`): leave it.
    if (!old.classList.contains('webgl-scene')) {
      for (const name of old.getAttributeNames()) {
        if (!fresh.hasAttribute(name)) old.removeAttribute(name);
      }
      for (const name of fresh.getAttributeNames()) {
        const value = fresh.getAttribute(name) ?? '';
        if (old.getAttribute(name) !== value) old.setAttribute(name, value);
      }
    }
    const html = fresh.innerHTML;
    if (this.served.get(old) === html) return;
    const mine = [...old.children];
    const theirs = [...fresh.children];
    const alike =
      mine.length === theirs.length &&
      mine.every((child, at) => child.tagName === theirs[at]?.tagName);
    if (depth > 0 && alike && mine.length > 0) {
      mine.forEach((child, at) => {
        const other = theirs[at];
        if (other) this.morph(child, other, depth - 1);
      });
    } else {
      for (const image of fresh.querySelectorAll('img')) {
        image.setAttribute('loading', 'eager');
        image.setAttribute('decoding', 'sync');
      }
      old.replaceChildren(...[...fresh.childNodes].map((node) => this.doc.importNode(node, true)));
      for (const child of old.children) this.seed(child, depth - 1);
    }
    this.served.set(old, html);
  }
}

/** A panel's own box in the window, and how far it is turned about its middle, in degrees. */
interface Standing {
  left: number;
  top: number;
  width: number;
  height: number;
  angle: number;
}

/**
 * The text nodes a selection covers, each cut at the selection's ends so that every one
 * of them is selected whole.
 */
function selectedTexts(range: Range, inside: HTMLElement): Text[] {
  const { startContainer, startOffset, endContainer, endOffset } = range;
  const walker = inside.ownerDocument.createTreeWalker(inside, NodeFilter.SHOW_TEXT);
  const touched: Text[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (range.intersectsNode(node)) touched.push(node as Text);
  }
  return touched.flatMap((text) => {
    const from = text === startContainer ? startOffset : 0;
    const to = text === endContainer ? endOffset : text.length;
    if (from >= to) return [];
    if (to < text.length) text.splitText(to);
    return [from > 0 ? text.splitText(from) : text];
  });
}

/** Takes a text out of a mark that holds it: what the mark holds after it gets one of its own. */
function lift(text: Text, mark: Element) {
  const after = text.ownerDocument.createRange();
  after.setStartAfter(text);
  after.setEnd(mark, mark.childNodes.length);
  const rest = mark.cloneNode(false) as Element;
  rest.append(after.extractContents());
  mark.after(text);
  if (rest.textContent !== '' || rest.querySelector('br')) text.after(rest);
  if (mark.textContent === '' && !mark.querySelector('br')) mark.remove();
}

/** The paragraphs of a text as it was typed: blocks are paragraphs, `<br>` a new line. */
export function readParagraphs(target: Element): string[] {
  const paragraphs: string[] = [];
  let loose: Run[] = [];
  const runs = (node: Node, emphasis: boolean, into: Run[]) => {
    for (const child of node.childNodes) {
      if (child.nodeType === 3) into.push({ text: child.textContent ?? '', emphasis });
      else if (child.nodeName === 'BR') {
        // The break a browser leaves at the end of a block is not a line of the text.
        if (child.nextSibling) into.push({ text: '\n', emphasis: false });
      } else if (child.nodeType === 1) {
        runs(child, emphasis || /^(EM|I|B|STRONG)$/.test(child.nodeName), into);
      }
    }
    return into;
  };
  const close = () => {
    if (loose.length > 0) paragraphs.push(toMarkup(loose));
    loose = [];
  };
  for (const child of target.childNodes) {
    if (child.nodeType === 1 && /^(P|DIV)$/.test(child.nodeName)) {
      close();
      paragraphs.push(toMarkup(runs(child, false, [])));
    } else if (child.nodeType === 3) loose.push({ text: child.textContent ?? '', emphasis: false });
    else if (child.nodeName === 'BR') loose.push({ text: '\n', emphasis: false });
    else if (child.nodeType === 1) runs(child, /^(EM|I|B|STRONG)$/.test(child.nodeName), loose);
  }
  close();
  return paragraphs;
}
