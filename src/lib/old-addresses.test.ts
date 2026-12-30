import { describe, expect, it } from 'vitest';
import { OLD_PROJECTS, oldAddresses } from './old-addresses';

describe('oldAddresses', () => {
  it('leads an old address to the case study of the same work', () => {
    expect(oldAddresses(['bmwf06'])['/home/project/bmw-f06']).toBe('/bmwf06/');
  });

  it('leads to the gallery where the case study is gone, or there never was one', () => {
    const addresses = oldAddresses([]);
    expect(Object.keys(addresses)).toHaveLength(Object.keys(OLD_PROJECTS).length);
    expect(new Set(Object.values(addresses))).toEqual(new Set(['/home/']));
  });

  it('names each case study once', () => {
    const slugs = Object.values(OLD_PROJECTS).filter((slug) => slug !== undefined);
    expect(new Set(slugs).size).toBe(slugs.length);
  });
});
