/**
 * The steps back and forward. A run of small changes of one kind (the arrow keys, a
 * number being typed) counts as one step: `key` names the kind, and a change with the
 * same key soon after the last replaces it.
 */
export const COALESCE_MS = 800;

export class History<T> {
  private past: T[] = [];
  private future: T[] = [];
  private lastKey: string | undefined;
  private lastAt = 0;

  present: T;
  private readonly limit: number;

  constructor(present: T, limit = 200) {
    this.present = present;
    this.limit = limit;
  }

  push(next: T, key?: string, now = Date.now()) {
    const joins = key !== undefined && key === this.lastKey && now - this.lastAt < COALESCE_MS;
    if (!joins) {
      this.past.push(this.present);
      if (this.past.length > this.limit) this.past.shift();
    }
    this.present = next;
    this.future = [];
    this.lastKey = key;
    this.lastAt = now;
  }

  get canUndo() {
    return this.past.length > 0;
  }
  get canRedo() {
    return this.future.length > 0;
  }

  undo(): T | undefined {
    const previous = this.past.pop();
    if (previous === undefined) return undefined;
    this.future.push(this.present);
    this.present = previous;
    this.lastKey = undefined;
    return previous;
  }

  redo(): T | undefined {
    const next = this.future.pop();
    if (next === undefined) return undefined;
    this.past.push(this.present);
    this.present = next;
    this.lastKey = undefined;
    return next;
  }
}
