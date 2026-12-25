import { describe, expect, it } from 'vitest';
import type { Duration } from './schema';
import {
  beatLength,
  compare,
  div,
  durationOf,
  fraction,
  isCompound,
  modulo,
  noteDurations,
  restDurations,
  sub,
  writtenDuration,
} from './time';

const signs = (ds: Duration[] | undefined): string =>
  (ds ?? []).map((d) => `${String(d.base)}${'.'.repeat(d.dots)}`).join(' ');

describe('fractions', () => {
  it('reduces and keeps the sign in the numerator', () => {
    expect(fraction(2, 4)).toEqual([1, 2]);
    expect(fraction(3, -6)).toEqual([-1, 2]);
    expect(fraction(0, 5)).toEqual([0, 1]);
    expect(() => fraction(1, 0)).toThrow(RangeError);
  });
  it('computes exactly', () => {
    expect(sub([1, 2], [1, 3])).toEqual([1, 6]);
    expect(div([1, 2], [1, 4])).toEqual([2, 1]);
    expect(modulo([7, 8], [1, 4])).toEqual([1, 8]);
    expect(compare([1, 3], [2, 6])).toBe(0);
  });
});

describe('durations', () => {
  it('values dotted signs', () => {
    expect(writtenDuration({ base: 4, dots: 0 })).toEqual([1, 4]);
    expect(writtenDuration({ base: 4, dots: 1 })).toEqual([3, 8]);
    expect(writtenDuration({ base: 2, dots: 2 })).toEqual([7, 8]);
  });
  it('finds the single sign of a value, if any', () => {
    expect(durationOf([3, 4])).toEqual({ base: 2, dots: 1 });
    expect(durationOf([5, 8])).toBeUndefined();
  });
  it('knows compound meters and their beat', () => {
    expect(isCompound({ beats: 6, beatType: 8 })).toBe(true);
    expect(isCompound({ beats: 3, beatType: 4 })).toBe(false);
    expect(beatLength({ beats: 6, beatType: 8 })).toEqual([3, 8]);
    expect(beatLength({ beats: 3, beatType: 4 })).toEqual([1, 4]);
  });
});

describe('§ 4.4.6: rests with the fewest signs', () => {
  const common = { beats: 4, beatType: 4 };
  it('never cross the middle of a 4/4 measure', () => {
    expect(signs(restDurations([1, 4], [1, 1], common))).toBe('4 2');
    expect(signs(restDurations([0, 1], [3, 4], common))).toBe('2 4');
    expect(signs(restDurations([1, 4], [3, 4], common))).toBe('4 4');
  });
  it('align to their value', () => {
    expect(signs(restDurations([1, 8], [1, 2], common))).toBe('8 4');
  });
  it('use a dotted beat only where it fills whole beats in compound meters', () => {
    const six = { beats: 6, beatType: 8 };
    expect(signs(restDurations([0, 1], [3, 4], six))).toBe('4. 4.');
    expect(signs(restDurations([1, 8], [3, 4], six))).toBe('4 4.');
  });
  it('fill a 3/4 measure with a dotted half, which is one sign', () => {
    expect(signs(restDurations([0, 1], [3, 4], { beats: 3, beatType: 4 }))).toBe('2.');
  });
  it('fall back to any combination when alignment is not enough', () => {
    expect(signs(restDurations([0, 1], [5, 16]))).toBe('4 16');
  });
  it('give up on lengths no sign can write', () => {
    expect(restDurations([0, 1], [1, 256])).toBeUndefined();
  });
});

describe('§ 4.4.5: tied values cut on the beats', () => {
  it('uses one sign when one sign is enough', () => {
    expect(signs(noteDurations([0, 1], [3, 8], { beats: 4, beatType: 4 }))).toBe('4.');
  });
  it('cuts on the beats otherwise', () => {
    expect(signs(noteDurations([1, 8], [3, 4], { beats: 4, beatType: 4 }))).toBe('8 4 4');
    expect(signs(noteDurations([0, 1], [5, 8], { beats: 6, beatType: 8 }))).toBe('4. 4');
  });
  it('works without a meter (inside tuplets)', () => {
    expect(signs(noteDurations([0, 1], [5, 8]))).toBe('2 8');
  });
});
