/**
 * Time positions a click can reach in a voice (interface § 2.3.6): the starts of the existing events
 * and, inside rests and long notes, a grid as long as the chosen duration. Inside tuplets only the
 * starts of the events count.
 */
import { eventDurations, eventOnsets } from '../model/invariants';
import type { Fraction, Voice } from '../model/schema';
import { add, compare, equals, less, modulo, sub, ZERO } from '../model/time';

export function clickOnsets(voice: Voice | undefined, measureLength: Fraction, unit: Fraction): Fraction[] {
  const result: Fraction[] = [];
  const push = (value: Fraction): void => {
    if (!result.some((r) => equals(r, value))) result.push(value);
  };
  const grid = (start: Fraction, end: Fraction): void => {
    if (unit[0] <= 0) return;
    // The first multiple of the unit, counted from the start of the measure, after `start`.
    const offset = modulo(start, unit);
    let point = equals(offset, ZERO) ? add(start, unit) : add(sub(start, offset), unit);
    while (less(point, end)) {
      push(point);
      point = add(point, unit);
    }
  };
  if (!voice) {
    push(ZERO);
    grid(ZERO, measureLength);
    return result.sort(compare);
  }
  const onsets = eventOnsets(voice, measureLength);
  const durations = eventDurations(voice, measureLength);
  const inTuplet = new Set<number>();
  for (const tuplet of voice.tuplets) {
    const first = voice.events.findIndex((e) => e.id === tuplet.firstEventId);
    for (let k = 0; k < tuplet.eventCount && first >= 0; k++) inTuplet.add(first + k);
  }
  voice.events.forEach((_, i) => {
    const onset = onsets[i];
    const length = durations[i];
    if (!onset || !length) return;
    push(onset);
    if (!inTuplet.has(i)) grid(onset, add(onset, length));
  });
  return result.sort(compare);
}

/** The event of a voice that starts exactly at an onset, if any. */
export function eventStartingAt(voice: Voice | undefined, measureLength: Fraction, onset: Fraction): number {
  if (!voice) return -1;
  return eventOnsets(voice, measureLength).findIndex((o) => equals(o, onset));
}

/** True when the onset falls inside one of the voice's tuplets (its first event included). */
export function insideTuplet(voice: Voice | undefined, measureLength: Fraction, onset: Fraction): boolean {
  if (!voice) return false;
  const onsets = eventOnsets(voice, measureLength);
  const durations = eventDurations(voice, measureLength);
  return voice.tuplets.some((tuplet) => {
    const first = voice.events.findIndex((e) => e.id === tuplet.firstEventId);
    const start = onsets[first];
    const lastIndex = first + tuplet.eventCount - 1;
    const lastOnset = onsets[lastIndex];
    const lastLength = durations[lastIndex];
    if (first < 0 || !start || !lastOnset || !lastLength) return false;
    return compare(start, onset) <= 0 && less(onset, add(lastOnset, lastLength));
  });
}
