import { runInNewContext } from 'node:vm';
import { beforeEach, describe, expect, it } from 'vitest';
import { HOLD } from './integration.ts';

/** A window with a clock that the test turns by hand. */
function fakeWindow(parentPath: string | null) {
  let ids = 0;
  const frames = new Map<number, (time: number) => void>();
  const timers = new Map<number, { run: () => void; repeats: boolean }>();
  const window: Record<string, unknown> = {
    requestAnimationFrame: (callback: (time: number) => void) => {
      frames.set(++ids, callback);
      return ids;
    },
    cancelAnimationFrame: (id: number) => frames.delete(id),
    setTimeout: (run: () => void) => {
      timers.set(++ids, { run, repeats: false });
      return ids;
    },
    clearTimeout: (id: number) => timers.delete(id),
    setInterval: (run: () => void) => {
      timers.set(++ids, { run, repeats: true });
      return ids;
    },
  };
  window.parent =
    parentPath === null ? window : { location: { pathname: parentPath }, parent: null };
  return {
    window: window as unknown as Window & {
      __editHold?: { held: boolean; hold(): void; release(): void };
    },
    /** A frame of the browser: everything that was asked for is called. */
    frame: () => {
      const due = [...frames];
      frames.clear();
      for (const [, callback] of due) callback(16);
    },
    /** Every timer comes due. */
    tick: () => {
      for (const [id, timer] of [...timers]) {
        if (!timer.repeats) timers.delete(id);
        timer.run();
      }
    },
  };
}

/** @param parentPath The address of the page that frames it; null: nothing frames it. */
function framed(parentPath: string | null = '/__edit/home/') {
  const fake = fakeWindow(parentPath);
  // The script as the page's head runs it.
  runInNewContext(HOLD, { window: fake.window });
  return fake;
}

describe('the clock a framed page is given', () => {
  let ran: string[];
  beforeEach(() => (ran = []));

  it('is given only in the editor’s frame', () => {
    expect(framed(null).window.__editHold).toBeUndefined();
    expect(framed('/moonments/').window.__editHold).toBeUndefined();
    expect(framed().window.__editHold?.held).toBe(false);
  });

  it('runs frames and timers as the browser does while nothing is held', () => {
    const { window, frame, tick } = framed();
    window.requestAnimationFrame(() => ran.push('frame'));
    window.setTimeout((word: string) => ran.push(word), 10, 'timeout');
    window.setInterval(() => ran.push('interval'), 10);
    frame();
    tick();
    tick();
    expect(ran).toEqual(['frame', 'timeout', 'interval', 'interval']);
  });

  it('holds the frames asked for before and during a hold, and runs them when it lets go', () => {
    const { window, frame } = framed();
    window.requestAnimationFrame(() => ran.push('asked before'));
    window.__editHold?.hold();
    window.requestAnimationFrame(() => ran.push('asked while held'));
    const cancelled = window.requestAnimationFrame(() => ran.push('cancelled'));
    window.cancelAnimationFrame(cancelled);
    frame();
    frame();
    expect(ran).toEqual([]);
    window.__editHold?.release();
    frame();
    expect(ran.sort()).toEqual(['asked before', 'asked while held']);
  });

  it('lets a loop go on from where it stopped', () => {
    const { window, frame } = framed();
    let count = 0;
    const loop = () => {
      count++;
      window.requestAnimationFrame(loop);
    };
    window.requestAnimationFrame(loop);
    frame();
    frame();
    window.__editHold?.hold();
    frame();
    frame();
    expect(count).toBe(2);
    window.__editHold?.release();
    frame();
    frame();
    expect(count).toBe(4);
  });

  it('keeps a timeout that comes due while held for afterwards, unless it was cleared', () => {
    const { window, tick } = framed();
    window.setTimeout(() => ran.push('due while held'), 10);
    const cleared = window.setTimeout(() => ran.push('cleared'), 10);
    window.__editHold?.hold();
    tick();
    window.clearTimeout(cleared);
    expect(ran).toEqual([]);
    window.__editHold?.release();
    expect(ran).toEqual(['due while held']);
  });

  it('skips an interval’s turns while held', () => {
    const { window, tick } = framed();
    window.setInterval(() => ran.push('turn'), 10);
    tick();
    window.__editHold?.hold();
    tick();
    tick();
    window.__editHold?.release();
    tick();
    expect(ran).toEqual(['turn', 'turn']);
  });
});
