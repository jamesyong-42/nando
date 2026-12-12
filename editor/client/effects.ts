/**
 * The sliders of the preview: how strong the site's effects are (src/lib/effects.ts).
 * The page in the frame runs as visitors have it, and a slider changes what its root
 * says of an effect while it runs; the strengths are saved to src/data/effects.json as
 * they are moved, for the whole site.
 */
import {
  designed,
  EFFECT_NAMES,
  EFFECTS,
  tuneOf,
  type Effect,
  type EffectName,
  type Effects,
} from '../../src/lib/effects.ts';
import { asDesigned, effectsFrom, fromPercent, percent, range, STEP } from '../lib/effects.ts';
import { api } from './api.ts';
import { h } from './dom.ts';

/** How long a slider waits for more movement before its strength is saved. */
const SAVE_AFTER_MS = 350;
/** How long after a save the page reloads the server asks for are taken to be its doing. */
const OWN_MS = 3000;

export interface EffectsPanel {
  readonly element: HTMLElement;
  readonly open: boolean;
  /** Shows or hides the sliders; shown, they are read from the site the first time. */
  toggle(open?: boolean): void;
  /** Says the strengths on the page in the frame: after every change, and on every page it opens. */
  apply(): void;
  /** Whether the site has just changed because a strength was saved: no page need reload. */
  readonly ownChange: boolean;
  /** Whether a strength is yet to be saved. */
  readonly unsaved: boolean;
  /** Saves what is not yet saved, and resolves when it is. */
  settle(): Promise<void>;
}

export function createEffects(options: {
  /** The page in the frame, while it is one of the site's. */
  page: () => { doc: Document; win: Window } | undefined;
  told: (error: unknown) => void;
  /** Called when the sliders are shown or hidden. */
  shown: (open: boolean) => void;
}): EffectsPanel {
  let values: Effects | undefined;
  let open = false;
  let timer = 0;
  let unsaved = false;
  let saving: Promise<void> | undefined;
  let savedAt = 0;
  const rows = new Map<EffectName, () => void>();

  const status = h('span', { class: 'saved', textContent: 'Saved' });
  const resetAll = h('button', {
    class: 'ghost',
    textContent: 'Reset all',
    title: 'Every effect as it was designed',
    on: {
      click: () => {
        values = designed();
        changed();
      },
    },
  });
  const list = h('div', { class: 'inspector' });

  function row(name: EffectName) {
    const effect: Effect = EFFECTS[name];
    const { min, max } = range(name);
    const id = `effect-${name}`;
    const input = h('input', {
      type: 'range',
      id,
      min: String(min),
      max: String(max),
      step: String(STEP),
    });
    // A mark where the effect is as it was designed.
    input.setAttribute('list', 'effect-designed');
    const amount = h('output', { class: 'amount' });
    amount.setAttribute('for', id);
    const reset = h('button', {
      class: 'icon',
      textContent: '↺',
      title: 'As designed',
      ariaLabel: `${effect.label}: as designed`,
      on: { click: () => set(1) },
    });
    const set = (strength: number) => {
      if (!values) return;
      values = { ...values, [name]: strength };
      changed();
    };
    input.addEventListener('input', () => set(fromPercent(name, Number(input.value))));
    input.addEventListener('dblclick', () => set(1));
    rows.set(name, () => {
      const strength = values?.[name] ?? 1;
      input.value = String(percent(strength));
      amount.textContent = `${percent(strength)}%`;
      reset.disabled = strength === 1;
    });
    return h('div', { class: 'effect' }, [
      h('div', { class: 'effect-top' }, [
        h('label', { class: 'effect-name', htmlFor: id, textContent: effect.label }),
        amount,
        reset,
      ]),
      input,
      h('p', { class: 'hint', textContent: effect.hint }),
    ]);
  }

  list.append(
    h('datalist', { id: 'effect-designed' }, [h('option', { value: '100' })]),
    h('p', {
      class: 'hint',
      textContent:
        'For the whole site. 100% is each effect as it was designed. Move the pointer and scroll on the page to feel a change; it is saved as it is made, and goes live with the next publish.',
    }),
    ...EFFECT_NAMES.map(row),
  );

  const element = h('aside', { class: 'side effects', ariaLabel: 'Effects' }, [
    h('header', { class: 'top' }, [
      h('span', { class: 'page-name', textContent: 'Effects' }),
      h('button', {
        class: 'icon',
        textContent: '×',
        title: 'Hide the sliders',
        ariaLabel: 'Hide the sliders',
        on: { click: () => toggle(false) },
      }),
    ]),
    h('div', { class: 'bar' }, [resetAll, status]),
    list,
  ]);

  /** Whether a slider has moved since the last save began: asked afresh after each wait. */
  const pending = () => unsaved;

  function show() {
    for (const sync of rows.values()) sync();
    resetAll.disabled = !values || asDesigned(values);
  }

  function apply() {
    const page = options.page();
    if (!values || !page) return;
    const root = page.doc.documentElement;
    const { attribute, properties } = tuneOf(values);
    if (attribute === undefined) delete root.dataset.tune;
    else root.dataset.tune = attribute;
    for (const [property, value] of Object.entries(properties)) {
      if (value === undefined) root.style.removeProperty(property);
      else root.style.setProperty(property, value);
    }
    // What the page draws only as it scrolls (a card's picture in its frame) is drawn again.
    page.win.dispatchEvent(new Event('resize'));
  }

  function changed() {
    show();
    apply();
    unsaved = true;
    status.textContent = 'Unsaved';
    clearTimeout(timer);
    timer = window.setTimeout(() => void settle(), SAVE_AFTER_MS);
  }

  async function settle(): Promise<void> {
    clearTimeout(timer);
    if (saving) {
      await saving;
      return settle();
    }
    if (!unsaved || !values) return;
    unsaved = false;
    const doc = values;
    status.textContent = 'Saving…';
    saving = (async () => {
      try {
        savedAt = Date.now();
        await api.saveData('effects', doc);
        savedAt = Date.now();
        if (!pending()) status.textContent = 'Saved';
      } catch (error) {
        status.textContent = 'Not saved';
        options.told(error);
      }
    })();
    await saving;
    saving = undefined;
    if (pending()) return settle();
  }

  function toggle(next = !open) {
    if (open === next) return;
    open = next;
    options.shown(open);
    if (!open || values) return;
    void api
      .data('effects')
      .then((stored) => {
        values = effectsFrom(stored);
        show();
        apply();
      })
      .catch(options.told);
  }

  return {
    element,
    get open() {
      return open;
    },
    toggle,
    apply,
    get ownChange() {
      return Date.now() - savedAt < OWN_MS;
    },
    get unsaved() {
      return unsaved || saving !== undefined;
    },
    settle,
  };
}
