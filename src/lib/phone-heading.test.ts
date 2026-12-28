import { describe, expect, it } from 'vitest';
import { headingRows, titleLines } from './phone-heading';

describe('titleLines', () => {
  it('breaks a title as the owner drew it: THE / PENGUI / N & THE / WHALE', () => {
    expect(titleLines('The Penguin & the Whale')).toBe(4);
  });

  it('puts as many words on a line as go on it', () => {
    expect(titleLines('F06')).toBe(1);
    expect(titleLines('One is it')).toBe(2);
    expect(titleLines('  Moon  ments ')).toBe(2);
  });

  it('breaks a word longer than a line where the line is full, and goes on behind it', () => {
    expect(titleLines('Extraordinary')).toBe(3);
    expect(titleLines('Extraordinary A')).toBe(3);
  });
});

describe('headingRows', () => {
  const page = { title: 'The Penguin & the Whale', credits: ['agency. One', 'role. Two'] };

  it('fits the window the owner drew it in, but for what it was lowered by since', () => {
    const rows = headingRows({ ...page, awards: ['One'] });
    expect(rows).toBeGreaterThan(530);
    expect(rows).toBeLessThanOrEqual(568 + 25);
  });

  it('needs less without awards, and more for every line', () => {
    const rows = headingRows(page);
    expect(rows).toBeLessThan(headingRows({ ...page, awards: ['One'] }));
    expect(headingRows({ ...page, title: `${page.title} again and again` })).toBeGreaterThan(rows);
    const long = 'my role. everything there is to do and then some more of it';
    expect(headingRows({ ...page, credits: [...page.credits, long] })).toBe(rows + 19 * 1);
    expect(headingRows({ ...page, credits: [...page.credits, long + long] })).toBe(rows + 19 * 2);
  });
});
