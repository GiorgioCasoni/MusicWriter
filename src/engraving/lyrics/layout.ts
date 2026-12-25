/**
 * Lyrics with chords (engine § 5.6). Pure: text widths come from the `measure` function, so the
 * algorithm is tested without a browser. Lengths in millimetres.
 *
 * For each line: the chord goes over its character; when a chord would touch the previous one, the
 * text before it widens (on the space between two words when there is one, otherwise inside the word
 * with a hyphen drawn there, not in the data); a line longer than the width breaks at the last space
 * that fits, and every chord follows its character.
 */
import type { ChordAnchor } from '../../core/model/schema';

export interface LyricsMetrics {
  /** Width of a piece of lyrics text. */
  text: (text: string) => number;
  /** Width of a chord symbol. */
  chord: (symbol: string) => number;
  /** Least space between two chord symbols. */
  chordGap: number;
}

export interface LyricRow {
  /** Index in the line of the first character of the row. */
  start: number;
  chords: { id: string; symbol: string; x: number; w: number; at: number }[];
  /**
   * Where the caret goes before each character of the row and after the last one, by index in the line.
   * Spaces dropped at a break belong to the end of the row before.
   */
  carets: { at: number; x: number }[];
  /** Pieces of text, each at its own x: the result does not depend on the browser's spacing. */
  segments: { text: string; x: number }[];
  /** Hyphens drawn in a word widened for its chords. */
  hyphens: { x1: number; x2: number }[];
  width: number;
}

const graphemes = new Intl.Segmenter('en', { granularity: 'grapheme' });

const isSpace = (char: string | undefined): boolean => char !== undefined && /\s/.test(char);

/** Lays out one line of lyrics, possibly on several rows. */
export function layoutLyricLine(
  text: string,
  chords: readonly ChordAnchor[],
  width: number,
  metrics: LyricsMetrics,
): LyricRow[] {
  const sorted = [...chords].sort((a, b) => a.at - b.at);
  const rows: LyricRow[] = [];
  let rest = text;
  let restChords = sorted;
  let offset = 0;
  const shift = (row: LyricRow, by: number): LyricRow => ({
    ...row,
    start: by,
    chords: row.chords.map((c) => ({ ...c, at: c.at + by })),
    carets: row.carets.map((c) => ({ ...c, at: c.at + by })),
  });
  // A safety bound: each iteration consumes at least one character or ends.
  for (let guard = 0; guard <= text.length + 1; guard++) {
    const row = layoutRow(rest, restChords, metrics);
    if (row.width <= width || !/\s/.test(rest.trim())) {
      rows.push(shift(row, offset));
      return rows;
    }
    const cut = breakPoint(rest, restChords, width, metrics);
    if (cut === undefined) {
      rows.push(shift(row, offset));
      return rows;
    }
    // Spaces at the break disappear; chords on them move to the next character.
    let next = cut;
    while (next < rest.length && isSpace(rest[next])) next++;
    const head = rest.slice(0, cut);
    const headRow = shift(
      layoutRow(
        head,
        restChords.filter((c) => c.at < cut),
        metrics,
      ),
      offset,
    );
    const endX = headRow.carets[headRow.carets.length - 1]?.x ?? 0;
    for (let k = cut + 1; k < next; k++) headRow.carets.push({ at: offset + k, x: endX });
    rows.push(headRow);
    offset += next;
    restChords = restChords.filter((c) => c.at >= cut).map((c) => ({ ...c, at: Math.max(0, c.at - next) }));
    rest = rest.slice(next);
  }
  return rows;
}

/** Index of the last space where the row, chords included, still fits. */
function breakPoint(
  text: string,
  chords: readonly ChordAnchor[],
  width: number,
  metrics: LyricsMetrics,
): number | undefined {
  let best: number | undefined;
  for (let i = 1; i < text.length; i++) {
    if (!isSpace(text[i]) || isSpace(text[i - 1])) continue;
    const row = layoutRow(
      text.slice(0, i),
      chords.filter((c) => c.at < i),
      metrics,
    );
    if (row.width <= width) best = i;
    else break;
  }
  if (best !== undefined) return best;
  // No space fits: break at the first space anyway, the row overflows as little as possible.
  for (let i = 1; i < text.length; i++) if (isSpace(text[i])) return i;
  return undefined;
}

/** One row without breaking. */
export function layoutRow(text: string, chords: readonly ChordAnchor[], metrics: LyricsMetrics): LyricRow {
  const spaceWidth = metrics.text(' ');
  // Extra space inserted before a character index.
  const inserted = new Map<number, number>();
  const hyphenAt = new Set<number>();
  const extraBefore = (index: number): number => {
    let total = 0;
    for (const [at, amount] of inserted) if (at <= index) total += amount;
    return total;
  };
  /** x of the character `at`, past the end of the text counting spaces. */
  const xOf = (at: number): number => {
    const inside = Math.min(at, text.length);
    return metrics.text(text.slice(0, inside)) + Math.max(0, at - text.length) * spaceWidth + extraBefore(at);
  };

  const placed: LyricRow['chords'] = [];
  let previousEnd = -Infinity;
  let previousAt = 0;
  for (const chord of chords) {
    let x = xOf(chord.at);
    const needed = previousEnd + metrics.chordGap - x;
    if (needed > 0) {
      // Prefer the last space between the previous chord and this one.
      let where = chord.at;
      for (let i = Math.min(chord.at, text.length) - 1; i > previousAt; i--) {
        if (isSpace(text[i])) {
          where = i;
          break;
        }
      }
      const insideWord =
        where === chord.at &&
        !isSpace(text[chord.at - 1]) &&
        chord.at < text.length &&
        !isSpace(text[chord.at]) &&
        chord.at > 0;
      inserted.set(where, (inserted.get(where) ?? 0) + needed);
      if (insideWord) hyphenAt.add(where);
      x = xOf(chord.at);
    }
    placed.push({ id: chord.id, symbol: chord.symbol, x, w: metrics.chord(chord.symbol), at: chord.at });
    previousEnd = x + metrics.chord(chord.symbol);
    previousAt = chord.at;
  }

  // Text pieces: cut where space was inserted.
  const cuts = [...new Set([0, ...[...inserted.keys()].filter((at) => at > 0 && at < text.length)])].sort(
    (a, b) => a - b,
  );
  const segments: LyricRow['segments'] = [];
  cuts.forEach((start, i) => {
    const end = cuts[i + 1] ?? text.length;
    const piece = text.slice(start, end);
    if (piece.length > 0) segments.push({ text: piece, x: xOf(start) });
  });
  const hyphens: LyricRow['hyphens'] = [...hyphenAt].map((at) => {
    const x2 = xOf(at);
    const x1 = x2 - (inserted.get(at) ?? 0);
    return { x1, x2 };
  });
  const textEnd = xOf(text.length);
  const chordsEnd = placed.reduce((end, c) => Math.max(end, c.x + metrics.chord(c.symbol)), 0);
  const carets = [...graphemes.segment(text)].map(({ index }) => ({ at: index, x: xOf(index) }));
  carets.push({ at: text.length, x: textEnd });
  return { start: 0, chords: placed, carets, segments, hyphens, width: Math.max(textEnd, chordsEnd) };
}
