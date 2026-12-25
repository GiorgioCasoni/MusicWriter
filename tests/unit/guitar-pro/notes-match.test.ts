/**
 * The notes of the document are those alphaTab reads (string, fret, duration).
 * Differences are allowed only in a measure that the report names with a code that changes notes.
 */
import { basename } from 'node:path';
import { describe, expect, it } from 'vitest';
import { eventDurations, measureDurations } from '../../../src/core/model/invariants';
import type { ImportIssueCode } from '../../../src/import/issues';
import { readWithAlphaTab } from '../../../src/import/guitar-pro/testing';
import { allFiles, bytesOf, imported, must } from './files';

/** Codes after which a measure may legitimately differ from what alphaTab reads. */
const CHANGES_NOTES: readonly ImportIssueCode[] = [
  'duration',
  'measureLong',
  'measureShort',
  'voices',
  'fretRange',
  'stringConflict',
  'drumSound',
];

const sameLength = (a: readonly [number, number], b: readonly [number, number]): boolean => a[0] * b[1] === b[0] * a[1];

describe('notes as alphaTab reads them', () => {
  it.each(allFiles())('GPI-2: %s keeps string, fret and duration of every note', (path) => {
    const { doc, issues } = imported(path);
    const tracks = readWithAlphaTab(bytesOf(path));
    const block = doc.blocks[0];
    if (block?.type !== 'score') throw new Error('no score');
    const lengths = measureDurations(block.measures);
    const excused = new Set(
      issues.filter((i) => CHANGES_NOTES.includes(i.code)).flatMap((i) => i.measures.map((m) => `${i.part}|${m}`)),
    );
    // The report names parts as the converter does: a repeated name gets the track number.
    const names = tracks.map((t, i) => t.name.trim() || `Track ${String(i + 1)}`);
    const labels = names.map((name, i) => (names.indexOf(name) === i ? name : `${name} (${String(i + 1)})`));
    // Tracks the report left out entirely have no part; the others are in order.
    const skipped = new Set(
      issues.filter((i) => i.code === 'trackStrings' || i.code === 'trackEmpty').map((i) => i.part),
    );
    const kept = tracks
      .map((track, i) => ({ track, label: must(labels[i], 'label') }))
      .filter((t) => !skipped.has(t.label));
    expect(block.parts).toHaveLength(kept.length);
    let compared = 0;

    block.parts.forEach((part, pi) => {
      const { track, label } = must(kept[pi], `track of part ${String(pi + 1)}`);
      part.measures.forEach((measure, mi) => {
        if (excused.has(`${label}|${String(mi + 1)}`)) return;
        measure.rows.forEach((row, ri) => {
          const bar = track.staves[ri]?.[mi] ?? [];
          bar.forEach((source, vi) => {
            const withNotes = source.some((b) => b.notes.length > 0);
            const voice = row.voices[vi];
            if (!withNotes) {
              expect(
                voice?.events.every((e) => e.notes.length === 0) ?? true,
                `${part.name} m${String(mi + 1)} v${String(vi + 1)}`,
              ).toBe(true);
              return;
            }
            if (!voice) throw new Error(`${part.name} m${String(mi + 1)}: voice ${String(vi + 1)} is missing`);
            const durations = eventDurations(voice, lengths[mi]);
            source.forEach((beat, bi) => {
              const where = `${basename(path)} ${part.name} m${String(mi + 1)} v${String(vi + 1)} beat ${String(bi + 1)}`;
              const event = must(voice.events[bi], where);
              expect(sameLength(must(durations[bi], where), beat.length), `${where}: duration`).toBe(true);
              if (track.percussion) {
                expect(event.notes.length > 0, `${where}: notes`).toBe(beat.notes.length > 0);
                return;
              }
              // alphaTab numbers strings from the lowest, the document from the highest (data model § 4.1).
              const expected = beat.notes
                .map((n) => (track.strings > 0 ? `${String(track.strings + 1 - n.string)}/${String(n.fret)}` : ''))
                .sort();
              const actual = event.notes
                .map((n) => (n.string === undefined ? '' : `${String(n.string)}/${String(n.fret)}`))
                .sort();
              expect(actual, `${where}: notes`).toEqual(expected);
              compared += event.notes.length;
            });
            // What follows the beats of the file can only be the rests that complete the measure.
            for (const extra of voice.events.slice(source.length)) expect(extra.notes).toHaveLength(0);
          });
        });
      });
    });
    expect(compared).toBeGreaterThan(0);
  });
});
