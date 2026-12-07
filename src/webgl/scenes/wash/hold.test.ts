import { describe, expect, it } from 'vitest';
import { scrollsPage } from './hold';

describe('scrollsPage', () => {
  it('knows the keys that scroll a page', () => {
    for (const key of [' ', 'PageDown', 'PageUp', 'ArrowDown', 'ArrowUp', 'Home', 'End']) {
      expect(scrollsPage(key)).toBe(true);
    }
  });

  it('leaves every other key alone', () => {
    for (const key of ['Tab', 'Enter', 'Escape', 'ArrowLeft', 'ArrowRight', 'a', 'f']) {
      expect(scrollsPage(key)).toBe(false);
    }
  });
});
