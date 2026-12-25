/**
 * Exact time arithmetic. Durations are fractions of a whole note, never floating-point numbers,
 * and they are compared without tolerance.
 */
import type { Duration, Fraction } from './schema';

export const ZERO: Fraction = [0, 1];

const gcd = (a: number, b: number): number => (b === 0 ? Math.abs(a) : gcd(b, a % b));
const lcm = (a: number, b: number): number => (a / gcd(a, b)) * b;

/** A reduced fraction with a positive denominator. */
export function fraction(n: number, d: number): Fraction {
  if (d === 0) throw new RangeError('Fraction with zero denominator');
  const sign = d < 0 ? -1 : 1;
  const g = gcd(n, d) || 1;
  return [(sign * n) / g + 0, (sign * d) / g];
}

export const add = (a: Fraction, b: Fraction): Fraction => fraction(a[0] * b[1] + b[0] * a[1], a[1] * b[1]);
export const sub = (a: Fraction, b: Fraction): Fraction => fraction(a[0] * b[1] - b[0] * a[1], a[1] * b[1]);
export const mul = (a: Fraction, b: Fraction): Fraction => fraction(a[0] * b[0], a[1] * b[1]);
export const div = (a: Fraction, b: Fraction): Fraction => fraction(a[0] * b[1], a[1] * b[0]);
export const compare = (a: Fraction, b: Fraction): number => a[0] * b[1] - b[0] * a[1];
export const equals = (a: Fraction, b: Fraction): boolean => compare(a, b) === 0;
export const less = (a: Fraction, b: Fraction): boolean => compare(a, b) < 0;
export const lessOrEqual = (a: Fraction, b: Fraction): boolean => compare(a, b) <= 0;
export const isZero = (a: Fraction): boolean => a[0] === 0;
export const min = (a: Fraction, b: Fraction): Fraction => (less(a, b) ? a : b);
export const max = (a: Fraction, b: Fraction): Fraction => (less(a, b) ? b : a);
export const sum = (values: readonly Fraction[]): Fraction => values.reduce(add, ZERO);
/** `a mod b` for non-negative fractions. */
export function modulo(a: Fraction, b: Fraction): Fraction {
  const quotient = Math.floor((a[0] * b[1]) / (a[1] * b[0]));
  return sub(a, mul(b, [quotient, 1]));
}

/** Written value of a duration, dots included, tuplets excluded: 0 dots = 1, 1 dot = 3/2, 2 dots = 7/4. */
export function writtenDuration(d: Duration): Fraction {
  return mul([1, d.base], [2 ** (d.dots + 1) - 1, 2 ** d.dots]);
}

const BASES = [1, 2, 4, 8, 16, 32, 64] as const;

/** Every duration that one sign can write, longest first. */
export const SINGLE_DURATIONS: readonly Duration[] = BASES.flatMap((base) =>
  [0, 1, 2].map((dots) => ({ base, dots })),
).sort((a, b) => compare(writtenDuration(b), writtenDuration(a)));

/** The sign that writes exactly `value`, if there is one. */
export function durationOf(value: Fraction): Duration | undefined {
  return SINGLE_DURATIONS.find((d) => equals(writtenDuration(d), value));
}

/** Time signature as used for the rules of data model § 4.4. */
export interface Meter {
  beats: number;
  beatType: number;
}

export const meterLength = (meter: Meter): Fraction => fraction(meter.beats, meter.beatType);

/** Compound meters (6/8, 9/8, 12/8, 6/4…) group beats in threes. */
export const isCompound = (meter: Meter): boolean => meter.beats % 3 === 0 && meter.beats > 3 && meter.beatType >= 4;

/** The beat ("movimento"): a dotted value in compound meters. */
export const beatLength = (meter: Meter): Fraction =>
  isCompound(meter) ? fraction(3, meter.beatType) : fraction(1, meter.beatType);

/** Points inside [0, length) where a sequence of signs is cut. */
function cutPoints(step: Fraction | undefined, length: Fraction): Fraction[] {
  if (!step) return [];
  const points: Fraction[] = [];
  for (let p = step; less(p, length); p = add(p, step)) points.push(p);
  return points;
}

/** Splits [start, end) at the given points. */
function segments(start: Fraction, end: Fraction, points: readonly Fraction[]): [Fraction, Fraction][] {
  const inner = points.filter((p) => less(start, p) && less(p, end));
  const bounds = [start, ...inner, end];
  return bounds.slice(1).map((b, i) => [bounds[i] ?? start, b]);
}

/**
 * Fewest signs that fill [start, end) exactly. First tries signs aligned to their own value
 * (a quarter on a quarter; a dotted value only from a beat, for whole beats), then any combination.
 * Returns undefined when no combination of signs adds up to the length (e.g. 1/256).
 */
function fill(start: Fraction, end: Fraction, beat: Fraction | undefined): Duration[] | undefined {
  const aligned: Duration[] = [];
  let position = start;
  while (less(position, end)) {
    const remaining = sub(end, position);
    const next = SINGLE_DURATIONS.find((d) => {
      const value = writtenDuration(d);
      if (!lessOrEqual(value, remaining)) return false;
      if (d.dots === 0) return isZero(modulo(position, value));
      return beat !== undefined && isZero(modulo(position, beat)) && isZero(modulo(value, beat));
    });
    if (!next) break;
    aligned.push(next);
    position = add(position, writtenDuration(next));
  }
  if (equals(position, end)) return aligned;
  return fewestSigns(sub(end, start));
}

/** Coin change over all single signs: the fewest signs whose values add up to `length`. */
function fewestSigns(length: Fraction): Duration[] | undefined {
  const unit = SINGLE_DURATIONS.reduce((acc, d) => lcm(acc, writtenDuration(d)[1]), length[1]);
  const target = (length[0] * unit) / length[1];
  if (target > 100_000) return undefined;
  const values = SINGLE_DURATIONS.map((d) => {
    const v = writtenDuration(d);
    return (v[0] * unit) / v[1];
  });
  const best = new Array<number>(target + 1).fill(Infinity);
  const choice = new Array<number>(target + 1).fill(-1);
  best[0] = 0;
  for (let t = 1; t <= target; t++) {
    values.forEach((v, i) => {
      const previous = best[t - v];
      if (v <= t && previous !== undefined && previous + 1 < (best[t] ?? Infinity)) {
        best[t] = previous + 1;
        choice[t] = i;
      }
    });
  }
  if (!Number.isFinite(best[target])) return undefined;
  const result: Duration[] = [];
  for (let t = target; t > 0;) {
    const index = choice[t] ?? -1;
    const d = SINGLE_DURATIONS[index];
    const v = values[index];
    if (!d || v === undefined) return undefined;
    result.push(d);
    t -= v;
  }
  return result.sort((a, b) => compare(writtenDuration(b), writtenDuration(a)));
}

/**
 * Rests for [start, end) of a measure (data model § 4.4.6): fewest signs, never across the middle
 * of a 4/4 measure nor across a beat in compound meters. Without a meter (inside a tuplet) only
 * alignment applies.
 */
export function restDurations(start: Fraction, end: Fraction, meter?: Meter): Duration[] | undefined {
  let points: Fraction[] = [];
  const beat = meter ? beatLength(meter) : undefined;
  if (meter && isCompound(meter)) points = cutPoints(beatLength(meter), meterLength(meter));
  else if (meter && meter.beats === 4) points = [fraction(2, meter.beatType)];
  const result: Duration[] = [];
  for (const [a, b] of segments(start, end, points)) {
    // Inside one beat of a compound meter a single sign is enough (6/8: eighth, then quarter).
    const single = meter && isCompound(meter) ? durationOf(sub(b, a)) : undefined;
    const part = single ? [single] : fill(a, b, beat);
    if (!part) return undefined;
    result.push(...part);
  }
  return result;
}

/**
 * Tied notes for [start, end) (data model § 4.4.5): one sign when one sign can write the length,
 * otherwise the same cuts and alignment as rests, so that the beats stay visible.
 */
export function noteDurations(start: Fraction, end: Fraction, meter?: Meter): Duration[] | undefined {
  const single = durationOf(sub(end, start));
  return single ? [single] : restDurations(start, end, meter);
}
