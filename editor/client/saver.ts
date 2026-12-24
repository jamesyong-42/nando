/**
 * Saves a data file that is changed for the whole site beside whatever page is open (the
 * effects' strengths, the background): a moment after the last change, one request at a
 * time, and a change made meanwhile after it.
 */
import type { DataName } from '../lib/gallery.ts';
import { api } from './api.ts';

/** How long a change waits for more of its kind before it is saved. */
const SAVE_AFTER_MS = 350;
/** How long after a save the page reloads the server asks for are taken to be its doing. */
const OWN_MS = 3000;

export type Saving = 'saved' | 'saving' | 'unsaved' | 'error';

export interface Saver {
  /** Something has changed: it is saved soon. */
  save(): void;
  /** Saves what is not yet saved, and resolves when it is. */
  readonly settle: () => Promise<void>;
  /** Whether something is yet to be saved. */
  readonly unsaved: boolean;
  /** Whether the site has just changed because of a save from here: no page need reload. */
  readonly own: boolean;
}

export function createSaver(options: {
  name: DataName;
  /** What the file is to say; nothing while it has not been read. */
  value: () => unknown;
  status: (state: Saving) => void;
  told: (error: unknown) => void;
}): Saver {
  let timer = 0;
  let unsaved = false;
  let saving: Promise<void> | undefined;
  let savedAt = 0;

  /** Whether there has been a change since the last save began: asked afresh after each wait. */
  const pending = () => unsaved;

  async function settle(): Promise<void> {
    clearTimeout(timer);
    if (saving) {
      await saving;
      return settle();
    }
    const value = options.value();
    if (!unsaved || value === undefined) return;
    unsaved = false;
    options.status('saving');
    saving = (async () => {
      try {
        savedAt = Date.now();
        await api.saveData(options.name, value);
        savedAt = Date.now();
        if (!pending()) options.status('saved');
      } catch (error) {
        options.status('error');
        options.told(error);
      }
    })();
    await saving;
    saving = undefined;
    if (pending()) return settle();
  }

  return {
    save() {
      unsaved = true;
      options.status('unsaved');
      clearTimeout(timer);
      timer = window.setTimeout(() => void settle(), SAVE_AFTER_MS);
    },
    settle,
    get unsaved() {
      return unsaved || saving !== undefined;
    },
    get own() {
      return Date.now() - savedAt < OWN_MS;
    },
  };
}
