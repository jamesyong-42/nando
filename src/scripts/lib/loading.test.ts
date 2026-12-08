import { describe, expect, it } from 'vitest';
import { Loading } from './loading';

describe('Loading', () => {
  it('has all it needs when nothing is waited for', () => {
    expect(new Loading().arrived).toBe(1);
  });

  it('counts what has arrived by its share', () => {
    const loading = new Loading();
    const small = loading.wait(1);
    const large = loading.wait(3);
    expect(loading.arrived).toBe(0);
    small();
    expect(loading.arrived).toBe(0.25);
    large();
    expect(loading.arrived).toBe(1);
  });

  it('counts an arrival once', () => {
    const loading = new Loading();
    const one = loading.wait(1);
    loading.wait(1);
    one();
    one();
    expect(loading.arrived).toBe(0.5);
  });

  it('has waited for a promise that fails as for one that keeps', async () => {
    const loading = new Loading();
    loading.until(1, Promise.resolve());
    loading.until(1, Promise.reject(new Error('lost')));
    loading.wait(2);
    await Promise.resolve();
    await Promise.resolve();
    expect(loading.arrived).toBe(0.5);
  });
});
