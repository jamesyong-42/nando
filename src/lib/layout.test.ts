import { describe, expect, it } from 'vitest';
import { cropStyle, desktopCqw, frameStyle, phoneCqw, phoneFrameStyle } from './layout';

describe('canvas units', () => {
  it('maps the 1024-unit desktop canvas onto container width', () => {
    expect(desktopCqw(1024)).toBe('100cqw');
    expect(desktopCqw(512)).toBe('50cqw');
  });

  it('maps the 320-unit phone canvas onto container width', () => {
    expect(phoneCqw(320)).toBe('100cqw');
    expect(phoneCqw(80)).toBe('25cqw');
  });
});

describe('frameStyle', () => {
  it('places a frame with percentages horizontally and cqw vertically', () => {
    expect(frameStyle([102.4, 204.8, 512, 256])).toEqual({
      '--x': '10%',
      '--y': '20cqw',
      '--width': '50%',
      '--aspect': '2',
    });
  });

  it('keeps the exact strings the original layout produced', () => {
    // Regression guard: the published collages depend on these exact values.
    expect(frameStyle([17, 170.13, 316, 540])['--x']).toBe(`${17 / 10.24}%`);
  });
});

describe('phoneFrameStyle', () => {
  it('places a frame on the 320-unit canvas', () => {
    expect(phoneFrameStyle([32, 64, 160, 320])).toEqual({
      '--phone-x': '10%',
      '--phone-y': '20cqw',
      '--phone-width': '50%',
      '--phone-height': '100cqw',
    });
  });
});

describe('cropStyle', () => {
  it('shows the whole image by default', () => {
    expect(cropStyle()).toEqual({ '--left': '0%', '--top': '0%', '--w': '100%', '--h': '100%' });
  });

  it('scales and offsets the image so only the crop is visible', () => {
    expect(cropStyle([25, 0, 50, 100], 'phone-')).toEqual({
      '--phone-left': '-50%',
      '--phone-top': '0%',
      '--phone-w': '200%',
      '--phone-h': '100%',
    });
  });
});
