/**
 * Format migrations (data model § 4.7). `MIGRATIONS[n]` turns a version-n document into version n+1;
 * each is pure and keeps a sample file of version n in tests/fixtures forever.
 */
export type Migration = (doc: unknown) => unknown;
export type Migrations = Readonly<Record<number, Migration>>;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * 1 → 2 (NOT-15): the tempo of a measure keeps its text and moves beat and bpm into `metronome`,
 * which became optional. Anything that is not a format-1 tempo is left for the schema to judge.
 */
export function tempoWithOptionalMetronome(doc: unknown): unknown {
  if (!isRecord(doc)) return doc;
  const blocks = Array.isArray(doc.blocks) ? doc.blocks : undefined;
  return {
    ...doc,
    formatVersion: 2,
    ...(blocks && {
      blocks: blocks.map((block: unknown) => {
        if (!isRecord(block) || !Array.isArray(block.measures)) return block;
        return {
          ...block,
          measures: block.measures.map((measure: unknown) => {
            if (!isRecord(measure) || !isRecord(measure.tempo)) return measure;
            const { text, beat, bpm, ...rest } = measure.tempo;
            const tempo: Record<string, unknown> = { ...rest };
            if (text !== undefined && text !== '') tempo.text = text;
            if (beat !== undefined || bpm !== undefined) tempo.metronome = { beat, bpm };
            return { ...measure, tempo };
          }),
        };
      }),
    }),
  };
}

export const MIGRATIONS: Migrations = { 1: tempoWithOptionalMetronome };

/** Applies the migrations from `from` to `to`, in order. A missing step is a bug, and throws. */
export function migrate(doc: unknown, from: number, to: number, migrations: Migrations): unknown {
  let current = doc;
  for (let version = from; version < to; version++) {
    const step = migrations[version];
    if (!step) throw new Error(`Missing migration from format ${String(version)}`);
    current = step(current);
  }
  return current;
}
