import { HEART, type Point, type Verdict } from './lib/heart-gesture';

/** Where drawings are kept until they are saved: a page change must not lose them. */
const KEPT = 'heart-drawings';

interface Drawing {
  /** What it was meant as. */
  heart: boolean;
  /** The pen's path: x, y and milliseconds from its first point. */
  path: [number, number, number][];
}

function drawings(): Drawing[] {
  try {
    const kept: unknown = JSON.parse(sessionStorage.getItem(KEPT) ?? '[]');
    return Array.isArray(kept) ? (kept as Drawing[]) : [];
  } catch {
    return [];
  }
}

/**
 * `?heart=debug`: shows how the last loop the pen closed was judged
 * (lib/heart-gesture.ts), and collects drawings to judge it by. Draw, then press H if
 * that was meant as a heart or N if it was not; S saves them all as a file, Z takes the
 * last one back. Returns what the cursor tells of every point of the pen.
 */
export function setupHeartDebug(): (point: Point, verdict: Verdict | undefined) => void {
  const panel = document.createElement('div');
  panel.className = 'heart-debug';
  const picture = document.createElement('canvas');
  picture.width = picture.height = 240;
  const readout = document.createElement('pre');
  panel.append(picture, readout);
  document.body.append(panel);
  const context = picture.getContext('2d');

  const pen: Point[] = [];
  const kept = drawings();
  /** The best judgement since the pen last rested: a loop is judged at every point. */
  let best: Verdict | undefined;
  let last = 0;
  let note = '';

  function show() {
    const counted = `hearts ${kept.filter((drawing) => drawing.heart).length} · others ${kept.filter((drawing) => !drawing.heart).length}`;
    const measured = best
      ? [
          best.heart ? 'HEART' : `no: ${best.lacks}`,
          `off    ${best.off.toFixed(3)}  (≤ ${HEART.off})`,
          `cleft  ${best.cleft.toFixed(3)}  (≥ ${HEART.cleft})`,
          `point  ${best.foot.toFixed(3)}  (≤ ${HEART.point})`,
          `lean   ${((best.lean * 180) / Math.PI).toFixed(0)}°  slant ${best.slant.toFixed(2)}  wide ${best.stretch.toFixed(2)}`,
          `size   ${best.width.toFixed(0)} × ${best.height.toFixed(0)}`,
        ]
      : ['no loop closed yet'];
    readout.textContent = [
      ...measured,
      '',
      counted,
      'H heart · N not a heart',
      'Z undo · S save file',
      note,
    ].join('\n');
    if (!context) return;
    context.clearRect(0, 0, 240, 240);
    if (!best) return;
    const all = [...best.outline, ...best.ideal];
    const left = Math.min(...all.map((point) => point.x));
    const top = Math.min(...all.map((point) => point.y));
    const size = Math.max(
      Math.max(...all.map((point) => point.x)) - left,
      Math.max(...all.map((point) => point.y)) - top,
      1,
    );
    for (const [points, colour, width] of [
      [best.ideal, '#ff7a7a', 1],
      [best.outline, best.heart ? '#eaff00' : '#ffffff', 2],
    ] as const) {
      context.beginPath();
      for (const point of points) {
        context.lineTo(10 + ((point.x - left) / size) * 220, 10 + ((point.y - top) / size) * 220);
      }
      context.closePath();
      context.strokeStyle = colour;
      context.lineWidth = width;
      context.stroke();
    }
  }

  function store() {
    try {
      sessionStorage.setItem(KEPT, JSON.stringify(kept));
    } catch {
      note = 'could not keep the drawings: save them now';
    }
  }

  window.addEventListener('keydown', (event) => {
    const key = event.key.toLowerCase();
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (key === 'h' || key === 'n') {
      // What was drawn up to the last movement of the pen, as far back as a path remembers.
      const end = pen.at(-1);
      const drawn = pen.filter((point) => end && end.time - point.time <= HEART.remembers);
      const first = drawn[0];
      if (!first || drawn.length < 16) {
        note = 'nothing drawn';
      } else {
        kept.push({
          heart: key === 'h',
          path: drawn.map((point) => [
            Math.round(point.x),
            Math.round(point.y),
            Math.round(point.time - first.time),
          ]),
        });
        note = `kept as ${key === 'h' ? 'a heart' : 'not a heart'} (${best?.heart ? 'was recognised' : 'was not recognised'})`;
        pen.length = 0;
        store();
      }
    } else if (key === 'z') {
      note = kept.pop() ? 'took the last one back' : 'nothing to take back';
      store();
    } else if (key === 's') {
      const link = document.createElement('a');
      link.href = URL.createObjectURL(
        new Blob([JSON.stringify(kept)], { type: 'application/json' }),
      );
      link.download = 'heart-drawings.json';
      link.click();
      URL.revokeObjectURL(link.href);
      note = `saved ${kept.length} drawings as heart-drawings.json`;
    } else {
      return;
    }
    show();
  });

  show();
  return (point, verdict) => {
    // A rest of the pen begins a new drawing, as far as the readout goes.
    if (point.time - last > 700) best = undefined;
    last = point.time;
    pen.push(point);
    if (pen.length > 4000) pen.shift();
    if (!verdict) return;
    // A heart beats anything that is none; otherwise the nearer to a heart is the better.
    const better =
      !best ||
      (verdict.heart && !best.heart) ||
      (verdict.heart === best.heart && verdict.off <= best.off);
    if (better) {
      best = verdict;
      show();
    }
  };
}
