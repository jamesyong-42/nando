/**
 * Comments on the running page (the README, "Comments"). In the preview, C holds the
 * frame as it is (comment-frame.ts) and lays a sheet over it to mark it on: elements are
 * picked, notes put down, arrows, boxes and lines drawn. A finished comment is kept by
 * the server with an account of it in words (server/comments.ts); the list opens one
 * again on its page, scrolled to where it was.
 *
 * The sheet is the editor's, over the frame, not in the page: the page under it is
 * exactly what was held, and nothing of the marks can be taken for a part of it.
 */
import './comments.css';
import type {
  Comment,
  Described,
  Draft,
  Frame,
  Mark,
  Message,
  Point,
} from '../lib/comment-schema.ts';
import {
  bounds,
  boxBetween,
  counted,
  inWindow,
  moved,
  nextId,
  pinOf,
  scrollFor,
  shapeOf,
  simplify,
  summary,
  whole,
} from '../lib/comments.ts';
import type { Space } from '../lib/document.ts';
import { History } from '../lib/history.ts';
import { api } from './api.ts';
import {
  aimedAt,
  describe,
  elementAt,
  find,
  frameOf,
  hold,
  holderOf,
  partsIn,
  passedOver,
  shownAt,
  type Framed,
  type Where,
} from './comment-frame.ts';
import { h, typing } from './dom.ts';

type Tool = 'select' | 'note' | 'pen' | 'arrow' | 'box';

/** How far the pointer goes before a press is a drag, in pixels. */
const DRAG_PX = 3;
/** The shortest arrow and the smallest box that count as meant. */
const LEAST_PX = 8;
/** How long a page opened for a comment is given to come to rest, at least and at most. */
const REST_MS = [600, 3500] as const;
/** How often the open list looks for what an agent has answered. */
const NEWS_MS = 15_000;
/** How long “Discard?” waits for its second press. */
const SURE_MS = 4000;

const TOOLS: readonly { tool: Tool; key: string; label: string; hint: string; icon: string }[] = [
  {
    tool: 'select',
    key: 'v',
    label: 'Pick',
    hint: 'Pick an element of the page to comment on',
    icon: '<path d="M4 2.5l8.5 6-3.7.9 2.3 4.2-1.7.9-2.3-4.2L4 13z"/>',
  },
  {
    tool: 'note',
    key: 'n',
    label: 'Note',
    hint: 'Put a note down anywhere',
    icon: '<path d="M2.5 3h11v7.5H8.2L5 13.5v-3H2.5z"/>',
  },
  {
    tool: 'pen',
    key: 'p',
    label: 'Draw',
    hint: 'Draw by hand',
    icon: '<path d="M2.5 13.5l.9-3.4L10.6 2.9l2.5 2.5-7.2 7.2z"/><path d="M9 4.5l2.5 2.5"/>',
  },
  {
    tool: 'arrow',
    key: 'a',
    label: 'Arrow',
    hint: 'Draw an arrow: from what, to where',
    icon: '<path d="M3 13L13 3"/><path d="M7 3h6v6"/>',
  },
  {
    tool: 'box',
    key: 'b',
    label: 'Box',
    hint: 'Draw a box around a part of the frame',
    icon: '<rect x="2.5" y="4" width="11" height="8" rx="1"/>',
  },
];

const SVG = 'http://www.w3.org/2000/svg';

function drawn(tag: string, attributes: Record<string, string | number>): SVGElement {
  const element = document.createElementNS(SVG, tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, String(value));
  return element;
}

const icon = (paths: string) =>
  `<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" stroke-linecap="round">${paths}</svg>`;

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** A value without some of its keys. */
function without<T extends object, K extends keyof T>(value: T, ...keys: K[]): Omit<T, K> {
  const names: PropertyKey[] = keys;
  return Object.fromEntries(
    Object.entries(value).filter(([name]) => !names.includes(name)),
  ) as Omit<T, K>;
}

let made = 0;
const newId = () => `m${Date.now().toString(36)}${(made++).toString(36)}`;

/** A comment being made or changed: the frame that is held, and the marks on it. */
interface Session {
  /** The comment's number: its own, or the one it will most likely be given. */
  number: number;
  /** The comment that is being changed, if it is not a new one. */
  id: number | undefined;
  framed: Framed;
  where: Where;
  frame: Frame;
  steps: History<Mark[]>;
  tool: Tool;
  /** The mark whose card is open. */
  active: string | undefined;
  /** The drawing that strokes are still being added to. */
  drawing: string | undefined;
  /** What was picked before “Wider”, per mark, to come back to. */
  narrower: Map<string, Described[]>;
  changed: boolean;
  release: () => void;
}

type Gesture =
  | { kind: 'pen'; points: Point[] }
  | { kind: 'arrow' | 'box'; from: Point; to: Point }
  | { kind: 'move'; id: string; from: Point; mark: Mark; moved: boolean };

export interface CommentsUi {
  /** What goes into the stage, over the frame. */
  readonly parts: readonly HTMLElement[];
  /** The list, beside the page. */
  readonly list: HTMLElement;
  /** The button that opens the list, for the preview's floaters. */
  readonly pill: HTMLElement;
  /** Whether a frame is held for a comment. */
  readonly holding: boolean;
  /** How many comments are still open. */
  readonly open: number;
  /** A page has loaded in the frame. */
  bound(): void;
  /** Holds the frame and starts a comment on it. */
  start(): void;
  toggleList(open?: boolean): void;
  /** A key was pressed, in the editor or in the page. True if it was the comments'. */
  keys(event: KeyboardEvent): boolean;
  /** Before the frame is given to something else. False if a comment in the making keeps it. */
  leave(): boolean;
}

export function createComments(options: {
  frame: HTMLIFrameElement;
  /** The page in the frame, while it runs as visitors have it. */
  page: () => Framed | undefined;
  space: () => Space;
  /** Shows a page in the preview, in one of its layouts. */
  go: (address: string, space: Space) => void;
  /** What a page is called. */
  title: (path: string) => string;
  toast: (message: string, bad?: boolean) => void;
  told: (error: unknown) => void;
  /** The number of open comments has changed. */
  counted: () => void;
}): CommentsUi {
  let comments: Comment[] = [];
  let listOpen = false;
  let session: Session | undefined;
  let gesture: Gesture | undefined;
  /** Where the pointer is in the page, while the page has it. */
  let pointer: Point | undefined;
  /** A comment to open once its page stands in the frame. */
  let entering: Comment | undefined;
  let hovered: Element | undefined;
  let sure = 0;
  let saving = false;
  /** The comments whose threads are shown in the list, and what is typed there and not yet sent. */
  const threads = new Set<number>();
  const unsent = new Map<number, string>();

  // The sheet over the frame.
  const ink = drawn('svg', { class: 'c-ink' });
  const hover = h('div', { class: 'c-hover', hidden: true }, [
    h('span', { class: 'c-hover-name' }),
  ]);
  const pins = h('div', { class: 'c-pins' });
  const card = h('div', { class: 'c-card', hidden: true });
  const layer = h('div', { class: 'c-layer', hidden: true, tabIndex: -1 }, [
    ink as unknown as HTMLElement,
    hover,
    pins,
    card,
    h('div', { class: 'c-glow' }),
  ]);

  // The bars: which comment this is, and the tools.
  const badge = h('span', { class: 'c-number' });
  const naming = h('span', { class: 'c-naming' });
  const cancelButton = h('button', {
    class: 'ghost',
    textContent: 'Cancel',
    title: 'Leave this frame without keeping the comment (Esc)',
    on: { click: () => cancel() },
  });
  const flip = h('button', {
    class: 'icon',
    textContent: '⇅',
    title: 'Move these bars to the other edge, off what you want to mark',
    ariaLabel: 'Move the bars to the other edge',
    on: {
      click: () => {
        if ('commentBars' in document.body.dataset) delete document.body.dataset.commentBars;
        else document.body.dataset.commentBars = 'bottom';
      },
    },
  });
  const left = h('div', { class: 'c-bar c-left', hidden: true }, [
    badge,
    naming,
    cancelButton,
    flip,
  ]);

  const toolButtons = new Map<Tool, HTMLButtonElement>();
  for (const { tool, key, label, hint, icon: paths } of TOOLS) {
    const button = h('button', {
      class: 'c-tool',
      title: `${hint} (${key.toUpperCase()})`,
      ariaLabel: label,
      on: { click: () => setTool(tool) },
    });
    button.innerHTML = icon(paths);
    toolButtons.set(tool, button);
  }
  const undoButton = h('button', {
    class: 'icon',
    textContent: '↶',
    title: 'Undo (⌘Z)',
    on: { click: () => step(true) },
  });
  const redoButton = h('button', {
    class: 'icon',
    textContent: '↷',
    title: 'Redo (⇧⌘Z)',
    on: { click: () => step(false) },
  });
  const saveButton = h('button', {
    class: 'c-save',
    title: 'Finish: save this comment to the list (⌘↵)',
    on: { click: () => void finish() },
  });
  const right = h('div', { class: 'c-bar c-right', hidden: true }, [
    h('div', { class: 'c-tools', role: 'toolbar', ariaLabel: 'Marking tools' }, [
      ...toolButtons.values(),
    ]),
    h('div', { class: 'c-steps' }, [undoButton, redoButton]),
    saveButton,
  ]);

  // The list.
  const rows = h('div', { class: 'inspector c-rows' });
  const startButton = h('button', {
    class: 'c-save',
    textContent: 'Comment on this frame',
    title: 'Hold the page as it is now and mark it (C)',
    on: { click: () => start() },
  });
  const copyAll = h('button', {
    class: 'ghost',
    textContent: 'Copy the open ones',
    title: 'Every open comment as text, for whoever is to act on them',
    on: { click: () => void copy() },
  });
  const list = h('aside', { class: 'side c-list', ariaLabel: 'Comments' }, [
    h('header', { class: 'top' }, [
      h('span', { class: 'page-name', textContent: 'Comments' }),
      h('button', {
        class: 'icon',
        textContent: '×',
        title: 'Hide the list',
        ariaLabel: 'Hide the list',
        on: { click: () => toggleList(false) },
      }),
    ]),
    h('div', { class: 'bar' }, [startButton, h('kbd', { textContent: 'C' })]),
    rows,
    h('footer', { class: 'foot' }, [copyAll]),
  ]);
  const pill = h('button', {
    class: 'tune c-pill',
    title: 'The comments made on the site, and a new one (C)',
    ariaPressed: 'false',
    on: { click: () => toggleList() },
  });

  const openCount = () => comments.filter((comment) => comment.status === 'open').length;

  // What is held.
  function at(event: PointerEvent): Point {
    const box = layer.getBoundingClientRect();
    return [event.clientX - box.left, event.clientY - box.top];
  }

  /** What a mark lies on, said afresh from the page as it is held. */
  function placed(mark: Mark): Mark {
    if (!session) return mark;
    const { where } = session;
    const on = (point: Point) => {
      const element = elementAt(where, point);
      if (!element) return undefined;
      const said = describe(element, where);
      // On bare ground the element is only what the point is inside: its words say nothing.
      return shownAt(where, point) ? said : { ...without(said, 'text'), ground: true };
    };
    if (mark.kind === 'note') {
      const over = on(mark.at);
      const rest = without(mark, 'over');
      return over ? { ...rest, over } : rest;
    }
    if (mark.kind === 'arrow') {
      const fromOver = on(mark.from);
      const toOver = on(mark.to);
      // An arrow is stopped short of what it means, so as not to cover it.
      const aimed = aimedAt(where, mark.from, mark.to);
      const aims = aimed ? { by: aimed.by, over: describe(aimed.element, where) } : undefined;
      const rest = without(mark, 'fromOver', 'toOver', 'aims');
      return {
        ...rest,
        ...(fromOver ? { fromOver } : {}),
        ...(toOver ? { toOver } : {}),
        ...(aims ? { aims } : {}),
      };
    }
    if (mark.kind === 'box') {
      const [x, y, width, height] = mark.box;
      const corners: Point[] = [
        [x + width / 2, y + height / 2],
        [x + 1, y + 1],
        [x + width - 1, y + 1],
        [x + 1, y + height - 1],
        [x + width - 1, y + height - 1],
      ];
      return { ...mark, holds: partsIn(mark.box, where), over: passedOver(corners, where, 4) };
    }
    if (mark.kind === 'pen') {
      const points = mark.strokes.flat();
      const round = shapeOf(mark.strokes) === 'a closed loop';
      return {
        ...mark,
        over: round ? partsIn(bounds(points), where, 6) : passedOver(points, where),
      };
    }
    return mark;
  }

  /** A kept comment's marks on the page as it is now: its elements found again, the rest laid where they were. */
  function restored(comment: Comment, framed: Framed): Mark[] {
    const marks = inWindow(comment, framed.win.innerWidth, framed.win.scrollY);
    return marks.map((mark) => {
      if (mark.kind !== 'element') return placed(mark);
      const found = find(framed.doc, mark.element);
      if (!found || !session) return { ...mark, missing: true };
      return { ...without(mark, 'missing'), element: describe(found, session.where) };
    });
  }

  function start(from?: Comment) {
    const framed = options.page();
    if (session || !framed) return;
    entering = undefined;
    // The frame is described as it stops, before the sheet takes the pointer from the page.
    const release = hold(framed);
    const frame = frameOf(framed, pointer);
    session = {
      number: from?.id ?? nextId(comments.map((comment) => comment.id)),
      id: from?.id,
      framed,
      where: { ...framed, path: frame.path, canvas: frame.canvas },
      frame,
      steps: new History<Mark[]>([]),
      tool: 'select',
      active: undefined,
      drawing: undefined,
      narrower: new Map(),
      changed: false,
      release,
    };
    if (from) session.steps = new History<Mark[]>(restored(from, framed));
    document.body.dataset.commenting = '';
    layer.hidden = left.hidden = right.hidden = false;
    hovered = undefined;
    render();
    layer.focus({ preventScroll: true });
  }

  /** Lets the page go on. */
  function end() {
    if (!session) return;
    session.release();
    session = undefined;
    gesture = undefined;
    sure = 0;
    delete document.body.dataset.commenting;
    layer.hidden = left.hidden = right.hidden = card.hidden = hover.hidden = true;
    delete card.dataset.mark;
    // The keys are the page's again: C, and its own.
    options.frame.contentWindow?.focus();
    renderList();
  }

  function cancel() {
    if (!session) return;
    if (session.changed && Date.now() > sure) {
      sure = Date.now() + SURE_MS;
      cancelButton.textContent = 'Discard it?';
      cancelButton.classList.add('sure');
      window.setTimeout(() => {
        cancelButton.textContent = 'Cancel';
        cancelButton.classList.remove('sure');
      }, SURE_MS);
      return;
    }
    end();
  }

  async function finish() {
    if (!session || saving) return;
    const marks = session.steps.present;
    if (marks.length === 0) {
      options.toast('Nothing is marked yet: pick an element, or use a tool.');
      return;
    }
    const draft: Draft = { frame: session.frame, marks };
    saving = true;
    try {
      const kept =
        session.id === undefined
          ? await api.addComment(draft)
          : await api.saveComment(session.id, draft);
      comments = [...comments.filter((comment) => comment.id !== kept.id), kept].sort(
        (a, b) => a.id - b.id,
      );
      end();
      options.counted();
      options.toast(`Comment ${kept.id} is saved.`);
    } catch (error) {
      options.told(error);
    } finally {
      saving = false;
    }
  }

  // The marks.
  function change(marks: Mark[], key?: string) {
    if (!session) return;
    session.steps.push(marks, key);
    session.changed = true;
    render();
  }

  function step(back: boolean) {
    if (!session) return;
    if (!(back ? session.steps.undo() : session.steps.redo())) return;
    const still = session.steps.present.some((mark) => mark.id === session?.active);
    if (!still) session.active = undefined;
    session.drawing = undefined;
    session.changed = true;
    render(true);
  }

  function add(mark: Mark, open = true) {
    if (!session) return;
    change([...session.steps.present, mark]);
    if (open) activate(mark.id, true);
  }

  function replace(id: string, next: (mark: Mark) => Mark, key?: string) {
    if (!session) return;
    change(
      session.steps.present.map((mark) => (mark.id === id ? next(mark) : mark)),
      key,
    );
  }

  function remove(id: string) {
    if (!session) return;
    if (session.active === id) session.active = undefined;
    if (session.drawing === id) session.drawing = undefined;
    change(session.steps.present.filter((mark) => mark.id !== id));
  }

  function setTool(tool: Tool) {
    if (!session) return;
    session.tool = tool;
    // A drawing is one mark until something else is taken up.
    session.drawing = undefined;
    hovered = undefined;
    render();
  }

  function activate(id: string | undefined, type = false) {
    if (!session) return;
    session.active = id;
    if (id !== session.drawing) session.drawing = undefined;
    render();
    if (type) card.querySelector('textarea')?.focus({ preventScroll: true });
  }

  /** Makes an element's mark mean what holds it, or what was picked before that. */
  function widen(id: string, wider: boolean) {
    if (!session) return;
    const { where, narrower } = session;
    const mark = session.steps.present.find((one) => one.id === id);
    if (mark?.kind !== 'element') return;
    const before = narrower.get(id) ?? [];
    if (!wider) {
      const back = before.pop();
      if (back) replace(id, (one) => (one.kind === 'element' ? { ...one, element: back } : one));
      return;
    }
    const element = find(where.doc, mark.element);
    const holder = element && holderOf(element);
    if (!holder) return;
    narrower.set(id, [...before, mark.element]);
    replace(id, (one) =>
      one.kind === 'element' ? { ...one, element: describe(holder, where) } : one,
    );
  }

  // The sheet.
  function shapes(mark: Mark | Gesture, active: boolean): SVGElement[] {
    const made: SVGElement[] = [];
    const both = (tag: string, attributes: Record<string, string | number>, name = '') => {
      made.push(drawn(tag, { ...attributes, class: 'c-case' }));
      made.push(drawn(tag, { ...attributes, class: `c-line ${name}${active ? ' on' : ''}` }));
    };
    const line = (points: readonly Point[]) =>
      both('polyline', { points: points.map(([x, y]) => `${x},${y}`).join(' ') });
    if (mark.kind === 'element') {
      const [x, y, width, height] = mark.element.box;
      both('rect', { x, y, width, height, rx: 2 }, mark.missing ? 'c-filled c-gone' : 'c-filled');
    } else if (mark.kind === 'box') {
      const [x, y, width, height] = 'box' in mark ? mark.box : boxBetween(mark.from, mark.to);
      both('rect', { x, y, width, height, rx: 2 });
    } else if (mark.kind === 'arrow') {
      const [fx, fy] = mark.from;
      const [tx, ty] = mark.to;
      const angle = Math.atan2(ty - fy, tx - fx);
      const barb = (turn: number): Point => [
        tx - 14 * Math.cos(angle + turn),
        ty - 14 * Math.sin(angle + turn),
      ];
      line([mark.from, mark.to]);
      line([barb(0.45), mark.to, barb(-0.45)]);
    } else if (mark.kind === 'pen') {
      for (const stroke of 'strokes' in mark ? mark.strokes : [mark.points]) {
        // A dot is a stroke too.
        line(stroke.length === 1 ? [...stroke, ...stroke] : stroke);
      }
    }
    return made;
  }

  /** Where a mark's number stands: on the mark, and never outside the frame. */
  function pinAt(mark: Mark): Point {
    const [x, y] = pinOf(mark);
    const room = layer.getBoundingClientRect();
    return [
      Math.min(Math.max(16, x), room.width - 16),
      Math.min(Math.max(16, y), room.height - 16),
    ];
  }

  function pinFor(mark: Mark, index: number): HTMLElement {
    const [x, y] = pinAt(mark);
    const said = mark.text.trim();
    const button = h('button', {
      class: mark.id === session?.active ? 'c-pin on' : 'c-pin',
      textContent: String(index + 1),
      title: said || 'Say something about this mark',
      ariaLabel: `Mark ${index + 1}`,
      style: { left: `${x}px`, top: `${y}px` },
    });
    button.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      event.preventDefault();
      event.stopPropagation();
      activate(mark.id);
      gesture = { kind: 'move', id: mark.id, from: at(event), mark, moved: false };
      layer.setPointerCapture(event.pointerId);
    });
    button.addEventListener('dblclick', () => activate(mark.id, true));
    const holder = h('div', { class: 'c-mark' }, [button]);
    if (said && mark.id !== session?.active) {
      holder.append(
        h('span', { class: 'c-said', textContent: said, style: { left: `${x}px`, top: `${y}px` } }),
      );
    }
    return holder;
  }

  function cardTitle(mark: Mark): string {
    if (mark.kind === 'element') return capital(mark.element.name);
    if (mark.kind === 'note') return mark.over ? `Note on ${mark.over.name}` : 'Note';
    if (mark.kind === 'arrow') {
      const meant = mark.aims?.over ?? mark.toOver;
      return meant ? `Arrow to ${meant.name}` : 'Arrow';
    }
    if (mark.kind === 'box') {
      const [first] = mark.holds;
      return first ? `Box around ${first.name}${mark.holds.length > 1 ? ' and more' : ''}` : 'Box';
    }
    return 'Drawing';
  }

  /** The card of the mark that is open: what it is on, and what is said of it. */
  function buildCard(mark: Mark, index: number) {
    const area = h('textarea', {
      rows: 3,
      placeholder: 'What should change here?',
      value: mark.text,
      ariaLabel: `What mark ${index + 1} says`,
    });
    area.addEventListener('input', () => {
      replace(mark.id, (one) => ({ ...one, text: area.value }), `text:${mark.id}`);
    });
    const actions: HTMLElement[] = [];
    if (mark.kind === 'element') {
      actions.push(
        h('button', {
          class: 'ghost',
          textContent: 'Wider',
          title: 'Mean what holds this element',
          on: { click: () => widen(mark.id, true) },
        }),
        h('button', {
          class: 'ghost c-narrower',
          textContent: 'Narrower',
          title: 'Back to what was picked',
          on: { click: () => widen(mark.id, false) },
        }),
      );
    }
    card.replaceChildren(
      h('div', { class: 'c-card-top' }, [
        h('span', { class: 'c-number', textContent: String(index + 1) }),
        h('span', { class: 'c-card-name' }),
        h('button', {
          class: 'icon',
          textContent: '×',
          title: 'Close (Esc)',
          ariaLabel: 'Close',
          on: { click: () => activate(undefined) },
        }),
      ]),
      area,
      h('div', { class: 'c-card-foot' }, [
        ...actions,
        h('span', { class: 'c-spring' }),
        h('button', {
          class: 'ghost bad',
          textContent: 'Remove',
          title: 'Take this mark away (⌫)',
          on: { click: () => remove(mark.id) },
        }),
      ]),
    );
    card.dataset.mark = mark.id;
  }

  /** Puts the open card beside its mark, inside the frame. */
  function placeCard(mark: Mark) {
    const name = card.querySelector('.c-card-name');
    if (name) name.textContent = cardTitle(mark);
    const narrower = card.querySelector<HTMLButtonElement>('.c-narrower');
    if (narrower) narrower.disabled = (session?.narrower.get(mark.id)?.length ?? 0) === 0;
    const [x, y] = pinAt(mark);
    const width = card.offsetWidth;
    const height = card.offsetHeight;
    const room = layer.getBoundingClientRect();
    const leftAt = x + 18 + width < room.width - 8 ? x + 18 : x - 18 - width;
    const topAt = Math.min(Math.max(8, y - 14), room.height - height - 8);
    card.style.left = `${Math.min(Math.max(8, leftAt), room.width - width - 8)}px`;
    card.style.top = `${Math.max(8, topAt)}px`;
  }

  function showHover(element: Element | undefined) {
    hovered = element;
    if (!session || !element) {
      hover.hidden = true;
      return;
    }
    const said = describe(element, session.where);
    const [x, y, width, height] = said.box;
    hover.hidden = false;
    Object.assign(hover.style, {
      left: `${x}px`,
      top: `${y}px`,
      width: `${width}px`,
      height: `${height}px`,
    });
    const label = hover.firstElementChild;
    if (label) label.textContent = capital(said.name);
    hover.classList.toggle('low', y < 26);
  }

  /** @param rebuild Whether the open card is made again: after a step back, its words are other ones. */
  function render(rebuild = false) {
    if (!session) return;
    const marks = session.steps.present;
    layer.dataset.tool = session.tool;
    for (const [tool, button] of toolButtons) {
      button.setAttribute('aria-pressed', String(tool === session.tool));
    }
    badge.textContent = String(session.number);
    naming.textContent = `${session.id === undefined ? 'New comment' : 'Comment'} on ${options.title(session.frame.path)}`;
    undoButton.disabled = !session.steps.canUndo;
    redoButton.disabled = !session.steps.canRedo;
    saveButton.textContent = session.id === undefined ? 'Save comment' : 'Save changes';
    saveButton.disabled = marks.length === 0;

    ink.replaceChildren(
      ...marks.flatMap((mark) => shapes(mark, mark.id === session?.active)),
      ...(gesture && gesture.kind !== 'move' ? shapes(gesture, true) : []),
    );
    pins.replaceChildren(...marks.map(pinFor));
    if (session.tool !== 'select') showHover(undefined);

    const index = marks.findIndex((mark) => mark.id === session?.active);
    const open = marks[index];
    if (!open) {
      card.hidden = true;
      delete card.dataset.mark;
      return;
    }
    if (rebuild || card.dataset.mark !== open.id) buildCard(open, index);
    card.hidden = false;
    placeCard(open);
  }

  layer.addEventListener('pointerdown', (event) => {
    if (!session || event.button !== 0 || event.target instanceof HTMLButtonElement) return;
    if (card.contains(event.target as Node)) return;
    event.preventDefault();
    layer.focus({ preventScroll: true });
    const point = at(event);
    const { tool } = session;
    if (tool === 'select') {
      const element = hovered ?? elementAt(session.where, point);
      if (!element) {
        activate(undefined);
        return;
      }
      const said = describe(element, session.where);
      const there = session.steps.present.find(
        (mark) => mark.kind === 'element' && mark.element.selector === said.selector,
      );
      if (there) activate(there.id, true);
      else add({ kind: 'element', id: newId(), text: '', element: said });
      showHover(undefined);
    } else if (tool === 'note') {
      add(placed({ kind: 'note', id: newId(), text: '', at: whole(point) }));
    } else {
      layer.setPointerCapture(event.pointerId);
      gesture =
        tool === 'pen' ? { kind: 'pen', points: [point] } : { kind: tool, from: point, to: point };
      if (session.active !== session.drawing) session.active = undefined;
      render();
    }
  });

  layer.addEventListener('pointermove', (event) => {
    if (!session) return;
    const point = at(event);
    if (!gesture) {
      if (session.tool !== 'select' || card.contains(event.target as Node)) return;
      const over =
        event.target instanceof HTMLButtonElement ? undefined : elementAt(session.where, point);
      if (over !== hovered) showHover(over);
      return;
    }
    if (gesture.kind === 'pen') {
      const last = gesture.points.at(-1);
      if (last && Math.hypot(point[0] - last[0], point[1] - last[1]) < 2) return;
      gesture.points.push(point);
      render();
    } else if (gesture.kind === 'move') {
      const dx = point[0] - gesture.from[0];
      const dy = point[1] - gesture.from[1];
      if (!gesture.moved && Math.hypot(dx, dy) < DRAG_PX) return;
      gesture.moved = true;
      const { mark, id } = gesture;
      replace(id, () => moved(mark, dx, dy), `move:${id}`);
    } else {
      gesture.to = point;
      render();
    }
  });

  const release = (event: PointerEvent) => {
    const done = gesture;
    gesture = undefined;
    if (!session || !done) return;
    if (layer.hasPointerCapture(event.pointerId)) layer.releasePointerCapture(event.pointerId);
    if (done.kind === 'move') {
      // Where it lies now is said afresh, without a step of its own.
      if (done.moved) {
        session.steps.present = session.steps.present.map((mark) =>
          mark.id === done.id ? placed(mark) : mark,
        );
        render();
      }
    } else if (done.kind === 'pen') {
      const stroke = simplify(done.points);
      const open = session.steps.present.find((mark) => mark.id === session?.drawing);
      if (open?.kind === 'pen' && open.strokes.length < 60) {
        replace(open.id, () => placed({ ...open, strokes: [...open.strokes, stroke] }));
      } else {
        const mark = placed({ kind: 'pen', id: newId(), text: '', strokes: [stroke], over: [] });
        session.drawing = mark.id;
        add(mark, false);
      }
    } else {
      const far = Math.hypot(done.to[0] - done.from[0], done.to[1] - done.from[1]) >= LEAST_PX;
      if (!far) render();
      else if (done.kind === 'arrow') {
        add(
          placed({
            kind: 'arrow',
            id: newId(),
            text: '',
            from: whole(done.from),
            to: whole(done.to),
          }),
        );
      } else {
        add(
          placed({
            kind: 'box',
            id: newId(),
            text: '',
            box: whole(boxBetween(done.from, done.to)),
            holds: [],
          }),
        );
      }
    }
  };
  layer.addEventListener('pointerup', release);
  layer.addEventListener('pointercancel', release);
  layer.addEventListener('pointerleave', () => {
    if (!gesture) showHover(undefined);
  });
  // The page under the sheet does not scroll: the frame is held.
  layer.addEventListener('wheel', (event) => event.preventDefault(), { passive: false });

  // The list.
  const day = (iso: string) =>
    new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  const hour = (iso: string) =>
    new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  const who = (message: Message) => (message.by === 'agent' ? 'Agent' : 'You');
  const did = (message: Message) =>
    message.does === 'done'
      ? 'marked it done'
      : message.does === 'reopened'
        ? 'opened it again'
        : '';

  /** A comment's thread: what was said of it since, and room for one more word. */
  function threadOf(comment: Comment): HTMLElement {
    const done = comment.status === 'done';
    const area = h('textarea', {
      rows: 2,
      placeholder: done ? 'Say what is still wanted: that opens it again' : 'Add a message',
      value: unsent.get(comment.id) ?? '',
      ariaLabel: `A message on comment ${comment.id}`,
    });
    const send = h('button', {
      class: 'ghost',
      textContent: done ? 'Send, and open it again' : 'Send',
      title: 'Add this to the comment’s thread (⌘↵)',
      on: { click: () => void say(comment) },
    });
    area.addEventListener('input', () => unsent.set(comment.id, area.value));
    area.addEventListener('keydown', (event) => {
      if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') void say(comment);
    });
    return h('div', { class: 'c-thread' }, [
      ...comment.thread.map((message) =>
        h('div', { class: `c-message ${message.by}` }, [
          h('span', {
            class: 'hint',
            textContent: [who(message), `${day(message.at)}, ${hour(message.at)}`, did(message)]
              .filter(Boolean)
              .join(' · '),
          }),
          message.text ? h('p', { textContent: message.text }) : null,
        ]),
      ),
      area,
      h('div', { class: 'c-thread-foot' }, [send]),
    ]);
  }

  function row(comment: Comment): HTMLElement {
    const done = comment.status === 'done';
    const last = comment.thread.at(-1);
    const shown = threads.has(comment.id);
    const count = comment.thread.length;
    const top = h('div', { class: 'c-row' }, [
      h(
        'button',
        {
          class: 'c-open',
          title: 'Open this frame again, to see it or to change the comment',
          on: { click: () => enter(comment) },
        },
        [
          h('span', { class: 'c-number', textContent: String(comment.id) }),
          h('span', { class: 'c-what' }, [
            h('span', { class: 'c-summary', textContent: summary(comment.marks) }),
            h('span', {
              class: 'hint',
              textContent: `${options.title(comment.frame.path)} · ${counted(comment.marks)} · ${day(comment.edited ?? comment.made)}`,
            }),
          ]),
        ],
      ),
      h('button', {
        class: 'icon',
        textContent: done ? '↺' : '✓',
        title: done ? 'Open it again' : 'Mark it as dealt with',
        ariaLabel: done
          ? `Open comment ${comment.id} again`
          : `Comment ${comment.id} is dealt with`,
        on: { click: () => void setStatus(comment, done ? 'open' : 'done') },
      }),
      h('button', {
        class: 'icon',
        textContent: '⧉',
        title: 'Copy it as text, for whoever is to act on it',
        ariaLabel: `Copy comment ${comment.id} as text`,
        on: { click: () => void copy(comment.id) },
      }),
      h('button', {
        class: 'icon',
        textContent: '×',
        title: 'Remove it (to .editor/trash)',
        ariaLabel: `Remove comment ${comment.id}`,
        on: { click: () => void discard(comment) },
      }),
    ]);
    // The thread's last word shows without opening it: what the agent did, what is still wanted.
    const latest = last ? `${who(last)}: ${last.text || did(last)}` : 'Add a message';
    const toggle = h(
      'button',
      {
        class: last?.by === 'agent' ? 'c-thread-toggle agent' : 'c-thread-toggle',
        title: shown ? 'Hide the thread' : 'What was said of this comment since, and a word more',
        ariaExpanded: String(shown),
        on: {
          click: () => {
            if (shown) threads.delete(comment.id);
            else threads.add(comment.id);
            renderList();
          },
        },
      },
      [
        h('span', { class: 'caret', textContent: shown ? '▾' : '▸' }),
        h('span', { class: 'c-latest', textContent: latest }),
        count > 1 ? h('span', { class: 'hint', textContent: String(count) }) : null,
      ],
    );
    return h('div', { class: done ? 'c-item done' : 'c-item' }, [
      top,
      toggle,
      shown ? threadOf(comment) : null,
    ]);
  }

  function renderList() {
    const open = openCount();
    pill.textContent = open > 0 ? `Comments ${open}` : 'Comments';
    pill.setAttribute('aria-pressed', String(listOpen));
    copyAll.disabled = open === 0;
    const here = options.page()?.win.location.pathname;
    const first = comments.filter((comment) => comment.frame.path === here);
    const rest = comments.filter((comment) => comment.frame.path !== here);
    const group = (heading: string, items: Comment[]) =>
      items.length === 0
        ? []
        : [
            h('h3', { textContent: heading }),
            // The open ones first, the newest at the top.
            ...[...items]
              .sort(
                (a, b) => Number(a.status === 'done') - Number(b.status === 'done') || b.id - a.id,
              )
              .map(row),
          ];
    rows.replaceChildren(
      ...(comments.length === 0
        ? [
            h('p', {
              class: 'empty',
              textContent:
                'No comments yet. Browse the site as a visitor would; when something should change, press C. The page stops as it is, and you mark it: pick elements, write notes, draw.',
            }),
          ]
        : [
            ...group('On this page', first),
            ...group(first.length > 0 ? 'On other pages' : 'All pages', rest),
          ]),
    );
  }

  /** Whether a word is being typed into a thread: the list is not drawn again under it. */
  const writing = () => rows.contains(document.activeElement) && typing(document.activeElement);

  /** @param quietly Whether a failure is kept to itself: when the list only looks for news. */
  async function load(quietly = false) {
    try {
      comments = await api.comments();
      if (!writing()) renderList();
      options.counted();
    } catch (error) {
      if (!quietly) options.told(error);
    }
  }

  async function say(comment: Comment) {
    const text = (unsent.get(comment.id) ?? '').trim();
    if (text === '') return;
    try {
      const next = await api.sayOnComment(comment.id, text);
      unsent.delete(comment.id);
      comments = comments.map((one) => (one.id === next.id ? next : one));
      renderList();
      options.counted();
      if (comment.status === 'done') options.toast(`Comment ${comment.id} is open again.`);
    } catch (error) {
      options.told(error);
    }
  }

  async function setStatus(comment: Comment, status: Comment['status']) {
    try {
      const next = await api.setCommentStatus(comment.id, status);
      comments = comments.map((one) => (one.id === next.id ? next : one));
      renderList();
      options.counted();
    } catch (error) {
      options.told(error);
    }
  }

  async function discard(comment: Comment) {
    try {
      await api.removeComment(comment.id);
      comments = comments.filter((one) => one.id !== comment.id);
      renderList();
      options.counted();
      options.toast(`Comment ${comment.id} is in the trash (.editor/trash/comments).`);
    } catch (error) {
      options.told(error);
    }
  }

  async function copy(id?: number) {
    try {
      await navigator.clipboard.writeText(await api.commentText(id));
      options.toast(
        id === undefined
          ? 'The open comments are copied, as text.'
          : `Comment ${id} is copied, as text.`,
      );
    } catch (error) {
      options.told(error);
    }
  }

  function toggleList(next = !listOpen) {
    listOpen = next;
    if (listOpen) document.body.dataset.comments = '';
    else delete document.body.dataset.comments;
    renderList();
    if (listOpen) void load();
  }

  /** Opens a kept comment on its page: there first, if the frame shows another. */
  function enter(comment: Comment) {
    if (session) return;
    const framed = options.page();
    const address = comment.frame.path + comment.frame.query;
    const here =
      framed &&
      framed.win.location.pathname + framed.win.location.search === address &&
      options.space() === comment.frame.space;
    entering = comment;
    if (here) arrive(comment, framed);
    else options.go(address, comment.frame.space);
  }

  /** Brings the page to where the comment was made, lets it come to rest there, and holds it. */
  function arrive(comment: Comment, framed: Framed) {
    const { doc, win } = framed;
    win.scrollTo({ top: scrollFor(comment.frame, win.innerWidth), behavior: 'instant' });
    const began = performance.now();
    document.body.dataset.commentArriving = '';
    const look = () => {
      const gone = entering !== comment || options.frame.contentDocument !== doc;
      const waited = performance.now() - began;
      const busy =
        doc.querySelector('[data-webgl-active]') !== null || 'gate' in doc.documentElement.dataset;
      if (!gone && (waited < REST_MS[0] || (busy && waited < REST_MS[1]))) {
        window.setTimeout(look, 100);
        return;
      }
      delete document.body.dataset.commentArriving;
      if (!gone) start(comment);
    };
    window.setTimeout(look, 100);
  }

  function bound() {
    // A page that loads under a held frame is another page: the comment has lost its frame.
    if (session) {
      end();
      options.toast('The page was loaded again, and the comment on it was let go.', true);
    }
    pointer = undefined;
    const framed = options.page();
    if (!framed) {
      entering = undefined;
      return;
    }
    framed.doc.addEventListener(
      'pointermove',
      (event) => (pointer = [event.clientX, event.clientY]),
      { passive: true },
    );
    framed.doc.documentElement.addEventListener('pointerleave', () => (pointer = undefined));
    renderList();
    if (entering) {
      const address = entering.frame.path + entering.frame.query;
      if (framed.win.location.pathname + framed.win.location.search === address) {
        arrive(entering, framed);
      } else entering = undefined;
    }
  }

  function keys(event: KeyboardEvent): boolean {
    const key = event.key.toLowerCase();
    const command = event.metaKey || event.ctrlKey;
    if (!session) {
      if (key !== 'c' || command || event.altKey || typing(event.target) || !options.page()) {
        return false;
      }
      event.preventDefault();
      start();
      return true;
    }
    // Leaving the preview is the editor's to answer (`leave`).
    if (command && key === 'e') return false;
    if (command && key === 'enter') {
      event.preventDefault();
      void finish();
    } else if (typing(event.target)) {
      if (key === 'escape') {
        activate(undefined);
        layer.focus({ preventScroll: true });
      }
    } else if (command && (key === 'z' || key === 'y')) {
      event.preventDefault();
      step(key === 'z' && !event.shiftKey);
    } else if (command || event.altKey) {
      return true;
    } else if (key === 'escape') {
      if (session.active) activate(undefined);
      else cancel();
    } else if ((key === 'backspace' || key === 'delete') && session.active) {
      event.preventDefault();
      remove(session.active);
    } else if (key === 'enter' && session.active) {
      event.preventDefault();
      activate(session.active, true);
    } else {
      const chosen = TOOLS.find((tool) => tool.key === key);
      if (chosen) setTool(chosen.tool);
    }
    return true;
  }

  function leave(): boolean {
    if (session?.changed) {
      options.toast('Save or cancel the comment first.', true);
      return false;
    }
    end();
    entering = undefined;
    return true;
  }

  window.addEventListener('resize', () => {
    // The marks are in the window's pixels as it was held: another size is another frame.
    if (session) render();
  });

  // An agent answers from outside the editor (`pnpm comments`): the list looks for its word.
  window.addEventListener('focus', () => {
    if (listOpen && !session) void load(true);
  });
  window.setInterval(() => {
    if (listOpen && !session && document.visibilityState === 'visible') void load(true);
  }, NEWS_MS);

  renderList();
  void load();

  return {
    parts: [layer, left, right],
    list,
    pill,
    get holding() {
      return session !== undefined;
    },
    get open() {
      return openCount();
    },
    bound,
    start: () => start(),
    toggleList,
    keys,
    leave,
  };
}
