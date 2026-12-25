/**
 * Chord diagram of a fretted instrument, the neck seen from above (CHD-1). Proportions of engine § 5.5,
 * with s = distance between strings: fret 1.25 s, dot 0.62 s, nut 0.18 s, lines 0.06 s, ○ and × 0.5 s.
 * In the vertical diagram the lowest string is on the left; in the horizontal one string 1 is on top.
 */
import type { ChordShape } from '../../core/model/schema';
import type { Drawing, Primitive } from './primitives';

type FrettedShape = Extract<ChordShape, { kind: 'fretted' }>;

export interface FretboardOptions {
  spacing: number;
  orientation: 'vertical' | 'horizontal';
  showFingers: boolean;
  /** The symbol above the diagram. */
  showName: boolean;
}

export function drawFretboard(shape: FrettedShape, options: FretboardOptions): Drawing {
  const s = options.spacing;
  const strings = shape.frets.length;
  const line = 0.06 * s;
  const fretLength = 1.25 * s;
  const nameSize = 1.5 * s;
  const nameHeight = options.showName ? nameSize * 1.15 : 0;
  const markerSize = 0.5 * s;
  const fingerSize = 0.8 * s;
  const vertical = options.orientation === 'vertical';
  const fretNumberRoom = 1.4 * s;
  const firstFretShown = shape.firstFret;
  const nut = firstFretShown === 1;
  const across = (strings - 1) * s;
  const along = shape.visibleFrets * fretLength;
  const primitives: Primitive[] = [];

  // Grid origin and the mapping from (string, distance along the neck) to the page.
  const pad = fretNumberRoom;
  const markerRoom = markerSize + 0.5 * s;
  const gridX = vertical ? pad : pad + markerRoom;
  const gridY = vertical ? nameHeight + markerRoom : nameHeight + 0.5 * s;
  /** String 1 is the highest: on the right when vertical, on top when horizontal. */
  const point = (string: number, distance: number): [number, number] =>
    vertical ? [gridX + (strings - string) * s, gridY + distance] : [gridX + distance, gridY + (string - 1) * s];

  for (let string = 1; string <= strings; string++) {
    const [x1, y1] = point(string, 0);
    const [x2, y2] = point(string, along);
    primitives.push({ kind: 'line', x1, y1, x2, y2, width: line });
  }
  for (let fret = 0; fret <= shape.visibleFrets; fret++) {
    const [x1, y1] = point(strings, fret * fretLength);
    const [x2, y2] = point(1, fret * fretLength);
    primitives.push({ kind: 'line', x1, y1, x2, y2, width: line });
  }
  if (nut) {
    const nutWidth = 0.18 * s;
    const [x, y] = point(strings, 0);
    primitives.push(
      vertical
        ? {
            kind: 'rect',
            x: x - line / 2,
            y: y - nutWidth,
            w: across + line,
            h: nutWidth,
            fill: 'black',
            strokeWidth: 0,
            radius: 0,
          }
        : {
            kind: 'rect',
            x: x - nutWidth,
            y: point(1, 0)[1] - line / 2,
            w: nutWidth,
            h: across + line,
            fill: 'black',
            strokeWidth: 0,
            radius: 0,
          },
    );
  } else {
    // Number of the first fret shown, beside it.
    const [x, y] = point(strings, fretLength / 2);
    const size = 1.1 * s;
    primitives.push(
      vertical
        ? {
            kind: 'text',
            x: x - 0.5 * s,
            y: y + size * 0.35,
            text: String(firstFretShown),
            size,
            weight: 'normal',
            anchor: 'end',
          }
        : {
            kind: 'text',
            x,
            y: point(strings, 0)[1] + 0.6 * s + size * 0.8,
            text: String(firstFretShown),
            size,
            weight: 'normal',
            anchor: 'middle',
          },
    );
  }

  const centre = (fret: number): number => (fret - firstFretShown + 0.5) * fretLength;
  const dot = 0.31 * s;
  for (const barre of shape.barres) {
    const [x1, y1] = point(barre.lastString, centre(barre.fret));
    const [x2, y2] = point(barre.firstString, centre(barre.fret));
    const x = Math.min(x1, x2) - dot;
    const y = Math.min(y1, y2) - dot;
    primitives.push({
      kind: 'rect',
      x,
      y,
      w: Math.abs(x2 - x1) + 2 * dot,
      h: Math.abs(y2 - y1) + 2 * dot,
      fill: 'black',
      strokeWidth: 0,
      radius: dot,
    });
  }
  shape.frets.forEach((fret, index) => {
    const string = index + 1;
    if (fret === 'x' || fret === 0) {
      const [x, y] = point(string, -markerRoom / 2 - (vertical && nut ? 0.09 * s : 0));
      const r = markerSize / 2;
      if (fret === 0) primitives.push({ kind: 'circle', cx: x, cy: y, r, fill: 'white', strokeWidth: line * 1.3 });
      else {
        primitives.push({ kind: 'line', x1: x - r, y1: y - r, x2: x + r, y2: y + r, width: line * 1.5 });
        primitives.push({ kind: 'line', x1: x - r, y1: y + r, x2: x + r, y2: y - r, width: line * 1.5 });
      }
      return;
    }
    const inBarre = shape.barres.some(
      (b) =>
        b.fret === fret &&
        string >= Math.min(b.firstString, b.lastString) &&
        string <= Math.max(b.firstString, b.lastString),
    );
    if (inBarre) return;
    const [cx, cy] = point(string, centre(fret));
    primitives.push({ kind: 'circle', cx, cy, r: dot, fill: 'black', strokeWidth: 0 });
  });

  let height = vertical ? gridY + along + 0.4 * s : gridY + across + 0.5 * s;
  let width = vertical ? gridX + across + pad : gridX + along + 0.4 * s;
  if (!nut && !vertical) height += 1.3 * s;
  if (options.showFingers && shape.fingers) {
    const room = fingerSize * 1.3;
    shape.fingers.forEach((finger, index) => {
      if (finger === null) return;
      const string = index + 1;
      const [x, y] = vertical ? point(string, along) : point(string, along);
      primitives.push(
        vertical
          ? {
              kind: 'text',
              x,
              y: y + room * 0.95,
              text: String(finger),
              size: fingerSize,
              weight: 'normal',
              anchor: 'middle',
            }
          : {
              kind: 'text',
              x: x + 0.5 * s,
              y: y + fingerSize * 0.35,
              text: String(finger),
              size: fingerSize,
              weight: 'normal',
              anchor: 'start',
            },
      );
    });
    if (vertical) height += room;
    else width += room;
  }
  if (options.showName) {
    primitives.push({
      kind: 'text',
      x: width / 2,
      y: nameSize,
      text: shape.symbol,
      size: nameSize,
      weight: 'bold',
      anchor: 'middle',
    });
  }
  return { width, height, primitives };
}
