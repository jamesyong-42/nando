import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { drawingOf } from './drawing';
import { HAND } from './wash-lead';

/** As the owner's picture is made: a capital that springs up, and a letter by hand. */
const picture = `<svg width="139" height="79" viewBox="0 0 139 79" fill="none">
  <style>
    .line-draw { stroke-dasharray: 102; stroke-dashoffset: 102; opacity: 0; }
    .g-n1 { transform-origin: 15px 36px;     animation: scale-n1 8s linear infinite; }
    .n1-main { animation: draw-n1-main 8s linear infinite; }
    .s-or { animation: anim-s-or 8s linear infinite; }
    @keyframes scale-n1 {
      0%, 2%      { transform: scale(0.55); animation-timing-function: cubic-bezier(0, 0.55, 0.45, 1); }
      4%          { transform: scale(1.07); }
      6%          { transform: scale(0.98); }
      8%, 92%     { transform: scale(1); }
      94%         { transform: scale(1.05); }
      98%, 100%   { transform: scale(0.55); }
    }
    @keyframes draw-n1-main {
      0%, 1.9%    { stroke-dashoffset: 102; opacity: 0; }
      2%          { stroke-dashoffset: 102; opacity: 1; animation-timing-function: cubic-bezier(0, 0.55, 0.45, 1); }
      6%, 94%     { stroke-dashoffset: 0;   opacity: 1; animation-timing-function: cubic-bezier(0.55, 0, 1, 0.45); }
      98%         { stroke-dashoffset: 102; opacity: 1; }
      98.1%, 100% { stroke-dashoffset: 102; opacity: 0; }
    }
    @keyframes anim-s-or {
      0%, 9.9%    { stroke-dashoffset: -102; opacity: 0; }
      10%         { stroke-dashoffset: -102; opacity: 1; }
      40%, 60%    { stroke-dashoffset: 0;    opacity: 1; }
      90%         { stroke-dashoffset: -102; opacity: 1; }
      90.1%, 100% { stroke-dashoffset: -102; opacity: 0; }
    }
  </style>
  <g class="g-n1">
    <path class="line-draw n1-main" pathLength="100" d="M4 20L11 19Z" stroke-width="1.5" stroke="#001EFF"/>
  </g>
  <path class="correa-stroke-rev s-or" pathLength="100" d="M90 60C85 60 83 58 82 56" stroke-width="5" stroke="#001EFF"/>
</svg>`;

describe('an animated drawing of the owner’s', () => {
  it('is read as strokes with their share of the writing', () => {
    const drawing = drawingOf(picture);
    expect(drawing.viewBox).toBe('0 0 139 79');
    expect(drawing.colour).toBe('#001EFF');
    expect(drawing.letters.map((letter) => letter.strokes)).toEqual([
      [{ d: 'M4 20L11 19Z', width: 1.5, from: 0.05, takes: 0.1, dashes: true, backwards: false }],
      [
        {
          d: 'M90 60C85 60 83 58 82 56',
          width: 5,
          from: 0.25,
          takes: 0.75,
          dashes: false,
          backwards: true,
        },
      ],
    ]);
  });

  it('with the spring of its capitals', () => {
    const { letters } = drawingOf(picture);
    expect(letters[0]?.spring).toEqual({ x: 15, y: 36, times: [0.05, 0.1, 0.15, 0.2] });
    expect(letters[1]?.spring).toBeUndefined();
  });

  it('may say in a rule what its strokes are painted with', () => {
    const ruled = picture
      .replace('.line-draw {', '.line-draw { stroke: #0010ff; stroke-width: 4.5;')
      .replace(' stroke-width="1.5" stroke="#001EFF"/>', '/>');
    const drawing = drawingOf(ruled);
    expect(drawing.colour).toBe('#0010ff');
    expect(drawing.letters[0]?.strokes[0]?.width).toBe(4.5);
    expect(() => drawingOf(picture.replace(' stroke-width="1.5"', ''))).toThrow(/no stroke-width/);
  });

  it('is refused where it is made otherwise', () => {
    expect(() => drawingOf('<svg viewBox="0 0 1 1"><path d="M0 0"/></svg>')).toThrow(/no <style>/);
    expect(() => drawingOf(picture.replace('@keyframes anim-s-or', '@keyframes other'))).toThrow(
      /anim-s-or/,
    );
  });

  it('can be read as the two of them are in the site’s media', () => {
    const data = JSON.parse(readFileSync('src/data/identity.json', 'utf8')) as {
      signature: string;
    };
    for (const src of [data.signature, HAND.src]) {
      const { letters } = drawingOf(readFileSync(`public${src}`, 'utf8'));
      const strokes = letters.flatMap((letter) => letter.strokes);
      expect(strokes.length).toBeGreaterThan(0);
      for (const { from, takes, width } of strokes) {
        expect(width).toBeGreaterThan(0);
        expect(from).toBeGreaterThanOrEqual(0);
        expect(from + takes).toBeLessThanOrEqual(1 + 1e-9);
      }
    }
  });
});
