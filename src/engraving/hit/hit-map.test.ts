import { describe, expect, it } from 'vitest';
import type { HeadRegion, StaffRegion } from '../types';
import { clefAt, hitTest, locateOnStaff, nearestOnset, onsetX } from './hit-map';

const staff: StaffRegion = {
  kind: 'staff',
  blockId: 'b1',
  partId: 'p1',
  rowId: 'r1',
  measureIndex: 0,
  tab: false,
  bounds: { x: 10, y: 20, w: 50, h: 6 },
  topLineY: 20,
  lineSpacing: 1.5,
  lines: 5,
  events: [
    { eventId: 'e1', x: 15, voiceIndex: 0, onset: [0, 1], clef: 'treble', fullMeasureRest: false },
    { eventId: 'e2', x: 30, voiceIndex: 0, onset: [1, 2], clef: 'bass', fullMeasureRest: false },
  ],
  noteStartX: 14,
  noteEndX: 58,
  clef: 'treble',
  length: [1, 1],
};
const tab: StaffRegion = {
  ...staff,
  rowId: 'r1',
  tab: true,
  bounds: { x: 10, y: 40, w: 50, h: 10 },
  topLineY: 40,
  lineSpacing: 2,
  lines: 6,
};
const head = (eventId: string, x: number, y: number, w = 1.6, h = 1.2): HeadRegion => ({
  kind: 'head',
  blockId: 'b1',
  eventId,
  onTab: false,
  bounds: { x, y, w, h },
});

describe('hit map (engine § 5.4)', () => {
  it('a point on a head returns its event, in page coordinates', () => {
    const slices = [{ x: 14, y: 100, hits: [staff, head('e1', 14, 20.5)] }];
    expect(hitTest(slices, 14 + 14.8, 100 + 21)).toMatchObject({ kind: 'head', region: { eventId: 'e1' } });
  });

  it('the smallest box wins where two overlap', () => {
    const slices = [{ x: 0, y: 0, hits: [head('big', 10, 10, 10, 10), head('small', 12, 12, 2, 2)] }];
    expect(hitTest(slices, 13, 13)).toMatchObject({ region: { eventId: 'small' } });
  });

  it('NOT-3: an empty spot gives the line or space and the nearest event', () => {
    expect(locateOnStaff(staff, 29, 20 + 1.5)).toMatchObject({ stepsBelowTop: 2, nearestEventId: 'e2' });
    expect(locateOnStaff(staff, 16, 20 + 0.8)).toMatchObject({ stepsBelowTop: 1, nearestEventId: 'e1' });
    // Ledger lines above the staff: negative steps.
    expect(locateOnStaff(staff, 16, 20 - 1.5)).toMatchObject({ stepsBelowTop: -2 });
  });

  it('TAB-2: a point on a tablature line gives the string, 1 at the top', () => {
    expect(locateOnStaff(tab, 20, 40)).toMatchObject({ string: 1 });
    expect(locateOnStaff(tab, 20, 48.3)).toMatchObject({ string: 5 });
    expect(locateOnStaff(tab, 20, 60)).toMatchObject({ string: 6 });
  });

  it('a point far from every staff hits nothing', () => {
    expect(hitTest([{ x: 0, y: 0, hits: [staff] }], 20, 80)).toBeUndefined();
    expect(hitTest([{ x: 0, y: 0, hits: [staff] }], 80, 22)).toBeUndefined();
  });

  it('NOT-3: time positions lie on straight lines through the attacks, from note start to note end', () => {
    expect(onsetX(staff, [0, 1])).toBe(15);
    expect(onsetX(staff, [1, 4])).toBe(22.5);
    expect(onsetX(staff, [3, 4])).toBe(44);
    expect(
      nearestOnset(
        staff,
        [
          [0, 1],
          [1, 4],
          [1, 2],
          [3, 4],
        ],
        24,
      ),
    ).toEqual([1, 4]);
    expect(nearestOnset(staff, [], 24)).toBeUndefined();
    const [first] = staff.events;
    if (!first) throw new Error('the test staff has events');
    const empty: StaffRegion = { ...staff, events: [{ ...first, fullMeasureRest: true, x: 36 }] };
    expect(onsetX(empty, [0, 1])).toBe(14);
    expect(onsetX(empty, [1, 2])).toBe(36);
  });

  it('NOT-9: the clef at a time position follows the clef changes of voice 1', () => {
    expect(clefAt(staff, [1, 4])).toBe('treble');
    expect(clefAt(staff, [3, 4])).toBe('bass');
  });
});
