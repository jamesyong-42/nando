import { describe, expect, it } from 'vitest';
import { paintedGrowth } from './weight';

describe('paintedGrowth', () => {
  it('is a fraction of a device pixel on Apple systems', () => {
    const mac =
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36';
    expect(paintedGrowth(mac)).toBeGreaterThan(0.1);
    expect(paintedGrowth(mac)).toBeLessThan(0.5);
  });

  it('is nothing elsewhere', () => {
    const windows =
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36';
    expect(paintedGrowth(windows)).toBe(0);
  });
});
