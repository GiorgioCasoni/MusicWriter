/**
 * From a point on a page to what is there (engine § 5.4). Pure arithmetic on the regions saved after the
 * layout: nothing calls VexFlow while the mouse moves (GEN-3).
 */
import type { Clef, Fraction } from '../../core/model/schema';
import type { HeadRegion, HitRegion, StaffRegion, ItemRegion } from '../types';

export interface PlacedRegions {
  x: number;
  y: number;
  hits: readonly HitRegion[];
}

export interface StaffHit {
  kind: 'staff';
  region: StaffRegion;
  /** Half spaces below the top line: 0 = top line, 1 = first space, 8 = bottom line of a staff. */
  stepsBelowTop: number;
  /** On tablature: 1 = top line (string 1). */
  string?: number;
  /** The event whose attack is nearest horizontally, if the measure has any. */
  nearestEventId?: string;
}

export type Hit = { kind: 'head'; region: HeadRegion } | StaffHit;

const inside = (x: number, y: number, b: { x: number; y: number; w: number; h: number }, margin = 0): boolean =>
  x >= b.x - margin && x <= b.x + b.w + margin && y >= b.y - margin && y <= b.y + b.h + margin;

/** How far outside the lines a click still belongs to a staff, in line spacings (ledger lines). */
const STAFF_REACH = 3;

/** Point in page millimetres. Heads win over staves; the smallest head box wins where they overlap. */
export function hitTest(slices: readonly PlacedRegions[], x: number, y: number): Hit | undefined {
  let head: HeadRegion | undefined;
  for (const slice of slices) {
    const lx = x - slice.x;
    const ly = y - slice.y;
    for (const region of slice.hits) {
      if (region.kind !== 'head' || !inside(lx, ly, region.bounds)) continue;
      if (!head || region.bounds.w * region.bounds.h < head.bounds.w * head.bounds.h) head = region;
    }
  }
  if (head) return { kind: 'head', region: head };

  let best: { hit: StaffHit; distance: number } | undefined;
  for (const slice of slices) {
    const lx = x - slice.x;
    const ly = y - slice.y;
    for (const region of slice.hits) {
      if (region.kind !== 'staff') continue;
      const { bounds } = region;
      if (lx < bounds.x || lx > bounds.x + bounds.w) continue;
      const reach = region.lineSpacing * STAFF_REACH;
      const distance = Math.max(bounds.y - ly, ly - (bounds.y + bounds.h), 0);
      if (distance > reach) continue;
      if (!best || distance < best.distance) best = { hit: locateOnStaff(region, lx, ly), distance };
    }
  }
  return best?.hit;
}

/** The diagram or progression measure under a point, if any. */
export function itemAt(slices: readonly PlacedRegions[], x: number, y: number): ItemRegion | undefined {
  for (const slice of slices) {
    for (const region of slice.hits) {
      if (region.kind === 'item' && inside(x - slice.x, y - slice.y, region.bounds)) return region;
    }
  }
  return undefined;
}

/** Line or space, string and nearest event of a point in slice coordinates. */
export function locateOnStaff(region: StaffRegion, x: number, y: number): StaffHit {
  const steps = Math.round((y - region.topLineY) / (region.lineSpacing / 2));
  const hit: StaffHit = { kind: 'staff', region, stepsBelowTop: steps };
  if (region.tab) {
    const string = Math.round((y - region.topLineY) / region.lineSpacing) + 1;
    hit.string = Math.min(region.lines, Math.max(1, string));
  }
  let nearest: { eventId: string; d: number } | undefined;
  for (const event of region.events) {
    const d = Math.abs(event.x - x);
    if (!nearest || d < nearest.d) nearest = { eventId: event.eventId, d };
  }
  if (nearest) hit.nearestEventId = nearest.eventId;
  return hit;
}

/**
 * Horizontal place of a time position in a measure: straight lines through the attacks of the drawn
 * events, from the note start to the note end of the measure. Only the drawing uses the fraction as a
 * number; the position written into the document stays exact.
 */
export function onsetX(region: StaffRegion, onset: Fraction): number {
  const value = (f: Fraction): number => f[0] / f[1];
  const anchors = new Map<number, number>();
  for (const event of region.events) {
    if (event.fullMeasureRest) continue;
    const t = value(event.onset);
    anchors.set(t, Math.min(anchors.get(t) ?? Infinity, event.x));
  }
  if (!anchors.has(0)) anchors.set(0, region.noteStartX);
  const end = value(region.length);
  anchors.set(end, Math.max(region.noteEndX, ...anchors.values()));
  const points = [...anchors.entries()].sort((a, b) => a[0] - b[0]);
  const t = value(onset);
  for (let i = 1; i < points.length; i++) {
    const [t1, x1] = points[i] ?? [0, 0];
    const [t0, x0] = points[i - 1] ?? [0, 0];
    if (t <= t1) return t1 === t0 ? x0 : x0 + ((x1 - x0) * (t - t0)) / (t1 - t0);
  }
  return points[points.length - 1]?.[1] ?? region.noteStartX;
}

/** The time position whose place is nearest to x. */
export function nearestOnset(region: StaffRegion, onsets: readonly Fraction[], x: number): Fraction | undefined {
  let best: { onset: Fraction; d: number } | undefined;
  for (const onset of onsets) {
    const d = Math.abs(onsetX(region, onset) - x);
    if (!best || d < best.d) best = { onset, d };
  }
  return best?.onset;
}

/** Clef in force at a time position of a measure: the clef of the last voice-1 event that starts before. */
export function clefAt(region: StaffRegion, onset: Fraction): Clef {
  let clef = region.clef;
  let latest: Fraction | undefined;
  for (const event of region.events) {
    if (event.voiceIndex !== 0) continue;
    const startsBefore = event.onset[0] * onset[1] <= onset[0] * event.onset[1];
    const later = !latest || event.onset[0] * latest[1] >= latest[0] * event.onset[1];
    if (startsBefore && later) {
      clef = event.clef;
      latest = event.onset;
    }
  }
  return clef;
}
