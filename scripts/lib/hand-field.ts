/**
 * A drawing made of filled outlines, as the distance to its edge: what a shader needs to
 * draw it crisp at any size, thin it, or let it run (scripts/hand-atlas.ts bakes the
 * handwritten words of the wash between pages with it). Pure, so it can be tested.
 *
 * The outlines may lie over one another, and over themselves, as the strokes of
 * handwriting do: the edge is that of all of them taken together.
 */

/** A straight piece of an outline: from (x0, y0) to (x1, y1). */
export type Piece = readonly [x0: number, y0: number, x1: number, y1: number];

/** The `d` of every `<path>` in an SVG, in the order they are drawn. */
export function pathsOf(svg: string): string[] {
  return [...svg.matchAll(/<path\b[^>]*?\bd="([^"]+)"/g)].flatMap(([, d]) => (d ? [d] : []));
}

/**
 * A path's outline in straight pieces no longer than `step`. It reads what a drawing
 * program writes for an outlined stroke: absolute M, L, C and Z. Anything else throws.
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
    const count = Math.max(1, Math.ceil(Math.hypot(toX - x, toY - y) / step));
    for (let i = 1; i <= count; i++) {
      const [nextX, nextY] = [x + ((toX - x) * i) / count, y + ((toY - y) * i) / count];
      pieces.push([
        x + ((toX - x) * (i - 1)) / count,
        y + ((toY - y) * (i - 1)) / count,
        nextX,
        nextY,
      ]);
    }
    [x, y] = [toX, toY];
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
      while (numbersAhead()) {
        const [ax, ay, bx, by, toX, toY] = [
          number(),
          number(),
          number(),
          number(),
          number(),
          number(),
        ];
        // No longer than its control points' way round, so the pieces are short enough.
        const length =
          Math.hypot(ax - x, ay - y) +
          Math.hypot(bx - ax, by - ay) +
          Math.hypot(toX - bx, toY - by);
        const count = Math.max(1, Math.ceil(length / step));
        const [fromX, fromY] = [x, y];
        let [lastX, lastY] = [x, y];
        for (let i = 1; i <= count; i++) {
          const t = i / count;
          const u = 1 - t;
          const nextX =
            u * u * u * fromX + 3 * u * u * t * ax + 3 * u * t * t * bx + t * t * t * toX;
          const nextY =
            u * u * u * fromY + 3 * u * u * t * ay + 3 * u * t * t * by + t * t * t * toY;
          pieces.push([lastX, lastY, nextX, nextY]);
          [lastX, lastY] = [nextX, nextY];
        }
        [x, y] = [toX, toY];
      }
    } else if (command === 'Z' || command === 'z') {
      if (x !== startX || y !== startY) line(startX, startY);
    } else {
      throw new Error(`a path command this does not read: ${command ?? 'nothing'}`);
    }
  }
  return pieces;
}

/** How often an outline goes round a point: nothing outside it. */
export function winding(outline: readonly Piece[], x: number, y: number): number {
  let turns = 0;
  for (const [x0, y0, x1, y1] of outline) {
    if (y0 <= y === y1 <= y) continue;
    // Where the piece crosses the point's level: only crossings to its right count.
    const across = x0 + ((y - y0) / (y1 - y0)) * (x1 - x0);
    if (across > x) turns += y1 > y0 ? 1 : -1;
  }
  return turns;
}

/** Whether a point is in any of the outlines. */
export function within(outlines: readonly (readonly Piece[])[], x: number, y: number): boolean {
  return outlines.some((outline) => winding(outline, x, y) !== 0);
}

/**
 * The edge of the outlines taken together: the pieces with the drawing on one side and
 * nothing on the other. A piece inside another stroke, or inside its own where a stroke
 * crosses itself, is no edge: left in, the drawing would crack there as it is thinned.
 */
export function edgeOf(outlines: readonly (readonly Piece[])[]): Piece[] {
  const beside = 1e-4;
  return outlines.flat().filter(([x0, y0, x1, y1]) => {
    const length = Math.hypot(x1 - x0, y1 - y0);
    if (length === 0) return false;
    const [middleX, middleY] = [(x0 + x1) / 2, (y0 + y1) / 2];
    const [asideX, asideY] = [((y1 - y0) / length) * beside, (-(x1 - x0) / length) * beside];
    return (
      within(outlines, middleX + asideX, middleY + asideY) !==
      within(outlines, middleX - asideX, middleY - asideY)
    );
  });
}

/** How far a point is from the nearest piece. */
export function distanceTo(edge: readonly Piece[], x: number, y: number): number {
  let least = Infinity;
  for (const [x0, y0, x1, y1] of edge) {
    const [alongX, alongY] = [x1 - x0, y1 - y0];
    const span = alongX * alongX + alongY * alongY;
    const t =
      span === 0 ? 0 : Math.min(1, Math.max(0, ((x - x0) * alongX + (y - y0) * alongY) / span));
    const [offX, offY] = [x - (x0 + alongX * t), y - (y0 + alongY * t)];
    least = Math.min(least, offX * offX + offY * offY);
  }
  return Math.sqrt(least);
}

/** A picture of distances: one number a pixel, row by row from the top. */
export interface Field {
  width: number;
  height: number;
  /** The distance to the edge at each pixel's middle, in the drawing's units: positive inside. */
  distances: Float32Array;
}

/**
 * The distances to the edge of a drawing `width` × `height` units large, with `room`
 * units around it, at `scale` pixels to a unit.
 */
export function fieldOf(
  outlines: readonly (readonly Piece[])[],
  width: number,
  height: number,
  room: number,
  scale: number,
): Field {
  const edge = edgeOf(outlines);
  const columns = Math.round((width + 2 * room) * scale);
  const rows = Math.round((height + 2 * room) * scale);
  const distances = new Float32Array(columns * rows);
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const [x, y] = [(column + 0.5) / scale - room, (row + 0.5) / scale - room];
      const far = distanceTo(edge, x, y);
      distances[row * columns + column] = within(outlines, x, y) ? far : -far;
    }
  }
  return { width: columns, height: rows, distances };
}

/**
 * How deep the drawing's strokes are: at the middle of each, the distance to the edge.
 * The usual one (`stem`: half a stroke's thickness) and the deepest (`depth`), in units.
 */
export function strokesOf({ width, height, distances }: Field): { stem: number; depth: number } {
  const ridge: number[] = [];
  for (let row = 1; row < height - 1; row++) {
    for (let column = 1; column < width - 1; column++) {
      const here = distances[row * width + column] ?? 0;
      if (here <= 0) continue;
      let top = true;
      for (let down = -1; down <= 1 && top; down++) {
        for (let across = -1; across <= 1; across++) {
          if ((distances[(row + down) * width + column + across] ?? 0) > here) top = false;
        }
      }
      if (top) ridge.push(here);
    }
  }
  ridge.sort((a, b) => a - b);
  return { stem: ridge[Math.floor(ridge.length / 2)] ?? 0, depth: ridge.at(-1) ?? 0 };
}

/**
 * The drawing as a picture to mask with, in a `url()` for CSS: its paths in one colour,
 * with their numbers rounded to hundredths of a unit.
 */
export function maskOf(paths: readonly string[], width: number, height: number): string {
  const short = (d: string) =>
    d
      .replace(/-?\d*\.\d+/g, (number) => String(Number(Number(number).toFixed(2))))
      .replace(/\s+/g, ' ');
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 ${width} ${height}'>${paths
    .map((d) => `<path d='${short(d)}'/>`)
    .join('')}</svg>`;
  return `url("data:image/svg+xml,${svg.replace(/[<>#%]/g, (character) => encodeURIComponent(character))}")`;
}
