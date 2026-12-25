/** Chord diagrams of a Guitar Pro file to the shapes of the document (GPI-2: chords with diagram). */
import type { model } from '@coderline/alphatab/core';
import { shapeIssues } from '../../core/model/invariants';
import type { ChordShape } from '../../core/model/schema';
import type { Ids } from './collect';

type FrettedShape = Extract<ChordShape, { kind: 'fretted' }>;

/** One shape per distinct diagram, shared by every chord that uses it. */
export class Shapes {
  readonly list: ChordShape[] = [];
  private readonly byKey = new Map<string, string>();

  constructor(private readonly ids: Ids) {}

  /**
   * The id of the shape drawn by `chord` on an instrument with `tuning`; undefined when the file has no
   * diagram, or one that the document cannot hold (then `broken` is true).
   */
  fretted(chord: model.Chord, symbol: string, tuning: readonly number[]): { id?: string; broken: boolean } {
    // alphaTab, like the document, lists the frets from string 1, the highest; -1 = not played.
    const values = chord.strings.map((v) => Math.round(v));
    if (values.length === 0 || values.every((v) => v < 0)) return { broken: false };
    if (values.length !== tuning.length || values.some((v) => v > 36)) return { broken: true };
    const frets = values.map((v) => (v < 0 ? ('x' as const) : v));
    const fretted = values.filter((v) => v > 0);
    const lowest = fretted.length > 0 ? Math.min(...fretted) : 1;
    const highest = fretted.length > 0 ? Math.max(...fretted) : 1;
    // The first fret drawn: the file's, unless a fretted note lies below it.
    const firstFret = Math.max(1, Math.min(Math.round(chord.firstFret) || 1, lowest));
    const visibleFrets = Math.max(4, highest - firstFret + 1);
    const barres: FrettedShape['barres'] = [];
    for (const fret of new Set(chord.barreFrets.map((f) => Math.round(f)))) {
      const strings = values.flatMap((v, i) => (v === fret ? [i + 1] : []));
      const firstString = Math.min(...strings);
      const lastString = Math.max(...strings);
      if (fret > 0 && strings.length >= 2) barres.push({ fret, firstString, lastString });
    }
    const shape: FrettedShape = {
      id: '',
      kind: 'fretted',
      symbol,
      tuning: [...tuning],
      frets,
      barres,
      firstFret,
      visibleFrets: Math.min(12, visibleFrets),
    };
    if (visibleFrets > 12 || shapeIssues(shape).length > 0) return { broken: true };
    const key = JSON.stringify({ ...shape, id: undefined });
    const known = this.byKey.get(key);
    if (known) return { id: known, broken: false };
    shape.id = this.ids.next('s');
    this.byKey.set(key, shape.id);
    this.list.push(shape);
    return { id: shape.id, broken: false };
  }
}
