/**
 * A drawing made with a pen, as what a shader needs to draw it crisp at any size and to
 * write it stroke by stroke: how far each place is from the edge of the ink, and when the
 * pen gets there (scripts/hand-atlas.ts bakes the handwritten words of the wash between
 * pages with it). Pure, so it can be tested.
 */

/** A straight piece of a line: from (x0, y0) to (x1, y1). */
export type Piece = readonly [x0: number, y0: number, x1: number, y1: number];

/** A line of a round pen, and when it is drawn, as shares of the whole writing (0…1). */
export interface PenStroke {
  d: string;
  width: number;
  from: number;
  takes: number;
}

/**
 * A path in straight pieces no longer than `step`. It reads what a drawing program writes
 * for a pen's line: absolute M, L, C, Q and Z. Anything else throws.
 */
export function flatten(d: string, step: number): Piece[] {
  const tokens = d.match(/[A-Za-z]|-?\d*\.?\d+(?:e[-+]?\d+)?/gi) ?? [];
  const pieces: Piece[] = [];
  let at = 0;
  let [x, y, startX, startY] = [0, 0, 0, 0];
  const number = () => {
    const value = Number(tokens[at++]);
    if (!Number.isFinite(value)) throw new Error(`not a number in a path, at token ${at - 1}`);
    return value;
  };
  const numbersAhead = () => at < tokens.length && !/^[A-Za-z]$/.test(tokens[at] ?? '');
  const line = (toX: number, toY: number) => {
    const [fromX, fromY] = [x, y];
    const count = Math.max(1, Math.ceil(Math.hypot(toX - x, toY - y) / step));
    for (let i = 1; i <= count; i++) {
      const [nextX, nextY] = [
        fromX + ((toX - fromX) * i) / count,
        fromY + ((toY - fromY) * i) / count,
      ];
      pieces.push([x, y, nextX, nextY]);
      [x, y] = [nextX, nextY];
    }
  };
  const curve = (ax: number, ay: number, bx: number, by: number, toX: number, toY: number) => {
    const [fromX, fromY] = [x, y];
    // No longer than its control points' way round, so the pieces are short enough.
    const length =
      Math.hypot(ax - x, ay - y) + Math.hypot(bx - ax, by - ay) + Math.hypot(toX - bx, toY - by);
    const count = Math.max(1, Math.ceil(length / step));
    for (let i = 1; i <= count; i++) {
      const t = i / count;
      const u = 1 - t;
      const nextX = u * u * u * fromX + 3 * u * u * t * ax + 3 * u * t * t * bx + t * t * t * toX;
      const nextY = u * u * u * fromY + 3 * u * u * t * ay + 3 * u * t * t * by + t * t * t * toY;
      pieces.push([x, y, nextX, nextY]);
      [x, y] = [nextX, nextY];
    }
  };
  while (at < tokens.length) {
    const command = tokens[at++];
    if (command === 'M') {
      [x, y] = [number(), number()];
      [startX, startY] = [x, y];
      while (numbersAhead()) line(number(), number());
    } else if (command === 'L') {
      while (numbersAhead()) line(number(), number());
    } else if (command === 'C') {
      while (numbersAhead()) curve(number(), number(), number(), number(), number(), number());
    } else if (command === 'Q') {
      while (numbersAhead()) {
        // The same curve, with a control point for either end.
        const [byX, byY, toX, toY] = [number(), number(), number(), number()];
        const third = (from: number, by: number) => from + ((by - from) * 2) / 3;
        curve(third(x, byX), third(y, byY), third(toX, byX), third(toY, byY), toX, toY);
      }
    } else if (command === 'Z' || command === 'z') {
      if (x !== startX || y !== startY) line(startX, startY);
    } else {
      throw new Error(`a path command this does not read: ${command ?? 'nothing'}`);
    }
  }
  return pieces;
}

/** How far a point is from a piece. */
export function distanceTo([x0, y0, x1, y1]: Piece, x: number, y: number): number {
  const [alongX, alongY] = [x1 - x0, y1 - y0];
  const span = alongX * alongX + alongY * alongY;
  const t =
    span === 0 ? 0 : Math.min(1, Math.max(0, ((x - x0) * alongX + (y - y0) * alongY) / span));
  return Math.hypot(x - (x0 + alongX * t), y - (y0 + alongY * t));
}

/** A picture of the writing: two numbers a pixel, row by row from the top. */
export interface Field {
  width: number;
  height: number;
  /** The distance to the ink's edge at each pixel's middle, in the drawing's units: positive inside. */
  distances: Float32Array;
  /**
   * When the pen first touches it, as a share of the writing (0…1): as the pen is round,
   * so is the end of a line that is half written. Beside the ink, when it comes nearest.
   */
  times: Float32Array;
}

/**
 * The writing on a drawing `width` × `height` units large, with `room` units around it,
 * at `scale` pixels to a unit. The lines are followed in pieces no longer than `step`.
 */
export function fieldOf(
  strokes: readonly PenStroke[],
  width: number,
  height: number,
  room: number,
  scale: number,
  step: number,
): Field {
  const pieces = strokes.flatMap(({ d, width: pen, from, takes }) => {
    const line = flatten(d, step);
    const lengths = line.map(([x0, y0, x1, y1]) => Math.hypot(x1 - x0, y1 - y0));
    const whole = lengths.reduce((sum, length) => sum + length, 0) || 1;
    let gone = 0;
    return line.map((piece, index) => {
      const time = from + (takes * gone) / whole;
      gone += lengths[index] ?? 0;
      return { piece, half: pen / 2, time };
    });
  });
  const columns = Math.round((width + 2 * room) * scale);
  const rows = Math.round((height + 2 * room) * scale);
  const distances = new Float32Array(columns * rows);
  const times = new Float32Array(columns * rows);
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const [x, y] = [(column + 0.5) / scale - room, (row + 0.5) / scale - room];
      let deepest = -Infinity;
      let nearest = 0;
      let touched = Infinity;
      for (const { piece, half, time } of pieces) {
        const inside = half - distanceTo(piece, x, y);
        if (inside >= 0) touched = Math.min(touched, time);
        if (inside > deepest) [deepest, nearest] = [inside, time];
      }
      distances[row * columns + column] = deepest;
      times[row * columns + column] = Number.isFinite(touched) ? touched : nearest;
    }
  }
  return { width: columns, height: rows, distances, times };
}

/** The drawing as a picture to mask with, in a `url()` for CSS: its lines in one colour. */
export function maskOf(strokes: readonly PenStroke[], width: number, height: number): string {
  const paths = strokes.map(
    ({ d, width: pen }) => `<path d='${d.replace(/\s+/g, ' ').trim()}' stroke-width='${pen}'/>`,
  );
  const svg =
    `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 ${width} ${height}'>` +
    `<g fill='none' stroke='#000' stroke-linecap='round' stroke-linejoin='round'>` +
    `${paths.join('')}</g></svg>`;
  return `url("data:image/svg+xml,${svg.replace(/[<>#%]/g, (character) => encodeURIComponent(character))}")`;
}
