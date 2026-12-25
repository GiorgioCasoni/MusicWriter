/** Chord on a piece of keyboard, keys to press marked with a dot (CHD-5). */
import { pitchToMidi } from '../../core/model/pitch';
import type { ChordShape } from '../../core/model/schema';
import type { Drawing, Primitive } from './primitives';

type KeyboardShape = Extract<ChordShape, { kind: 'keyboard' }>;

export interface KeyboardOptions {
  /** Width of a white key: the same s of the fretted diagrams. */
  spacing: number;
  showName: boolean;
}

/** Semitones of the white keys from C, and where each black key sits after its white key. */
const WHITE = [0, 2, 4, 5, 7, 9, 11];
const BLACK_AFTER: Record<number, number> = { 1: 0, 3: 1, 6: 3, 8: 4, 10: 5 };

export function drawKeyboard(shape: KeyboardShape, options: KeyboardOptions): Drawing {
  const w = options.spacing;
  const nameSize = 1.5 * w;
  const top = options.showName ? nameSize * 1.15 + 0.3 * w : 0;
  const whiteCount = shape.octaves * 7 + 1;
  const height = 4.5 * w;
  const blackWidth = 0.6 * w;
  const blackHeight = 0.62 * height;
  const line = 0.06 * w;
  const first = (shape.firstOctave + 1) * 12;
  const pressed = new Set(shape.notes.map(pitchToMidi));
  const primitives: Primitive[] = [];
  const dot = 0.28 * w;

  for (let i = 0; i < whiteCount; i++) {
    const x = i * w;
    primitives.push({ kind: 'rect', x, y: top, w, h: height, fill: 'white', strokeWidth: line, radius: 0 });
    const midi = first + Math.floor(i / 7) * 12 + (WHITE[i % 7] ?? 0);
    if (pressed.has(midi)) {
      primitives.push({
        kind: 'circle',
        cx: x + w / 2,
        cy: top + height - 0.75 * w,
        r: dot,
        fill: 'black',
        strokeWidth: 0,
      });
    }
  }
  for (let octave = 0; octave * 7 < whiteCount - 1; octave++) {
    for (const [semitone, after] of Object.entries(BLACK_AFTER)) {
      const x = (octave * 7 + after + 1) * w - blackWidth / 2;
      primitives.push({
        kind: 'rect',
        x,
        y: top,
        w: blackWidth,
        h: blackHeight,
        fill: 'black',
        strokeWidth: line,
        radius: 0,
      });
      const midi = first + octave * 12 + Number(semitone);
      if (pressed.has(midi)) {
        primitives.push({
          kind: 'circle',
          cx: x + blackWidth / 2,
          cy: top + blackHeight - 0.6 * w,
          r: dot * 0.85,
          fill: 'white',
          strokeWidth: 0,
        });
      }
    }
  }
  const width = whiteCount * w;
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
  return { width, height: top + height + line, primitives };
}
