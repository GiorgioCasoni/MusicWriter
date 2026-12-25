/**
 * From score time (whole notes, exact) to clock time (seconds). Seconds are the one place where the
 * performance leaves exact fractions: they are what the clock of the sound card counts.
 */
import type { Duration, Fraction } from '../model/schema';
import { compare, writtenDuration } from '../model/time';

export interface TempoChange {
  /** Where the tempo starts, in whole notes from the start of the performance. */
  at: Fraction;
  /** The metronome mark as written: so many `beat` per minute. */
  beat: Duration;
  bpm: number;
}

/** Without any metronome mark the score plays at ♩ = 120. */
export const DEFAULT_TEMPO: Omit<TempoChange, 'at'> = { beat: { base: 4, dots: 0 }, bpm: 120 };

const value = (f: Fraction): number => f[0] / f[1];

/** Seconds that one whole note lasts at this tempo. */
export const secondsPerWhole = (tempo: Omit<TempoChange, 'at'>): number =>
  60 / (tempo.bpm * value(writtenDuration(tempo.beat)));

/** Quarter notes per minute, as MIDI counts tempo. */
export const quarterBpm = (tempo: Omit<TempoChange, 'at'>): number =>
  tempo.bpm * value(writtenDuration(tempo.beat)) * 4;

/** Seconds from the start to `at`. `tempos` is sorted, and its first change is at 0. */
export function secondsAt(tempos: readonly TempoChange[], at: Fraction): number {
  let seconds = 0;
  for (let i = 0; i < tempos.length; i++) {
    const tempo = tempos[i];
    if (!tempo || compare(tempo.at, at) >= 0) break;
    const next = tempos[i + 1];
    const end = next && compare(next.at, at) < 0 ? next.at : at;
    seconds += (value(end) - value(tempo.at)) * secondsPerWhole(tempo);
  }
  return seconds;
}

/** Index of the last item whose `seconds` is at most `time`, or -1: the search of the cursor. */
export function lastAtOrBefore(items: readonly { seconds: number }[], time: number): number {
  let low = 0;
  let high = items.length - 1;
  let found = -1;
  while (low <= high) {
    const middle = (low + high) >> 1;
    if ((items[middle]?.seconds ?? Infinity) <= time) {
      found = middle;
      low = middle + 1;
    } else high = middle - 1;
  }
  return found;
}
