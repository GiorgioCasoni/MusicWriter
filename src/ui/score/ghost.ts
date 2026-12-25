/**
 * The ghost note (interface § 2.3, GEN-3): where a click in write mode would write, computed from the
 * click regions saved after the layout. Nothing here calls VexFlow; a dry run of the command says, only
 * when the target changes, whether the click would be accepted.
 */
import { wouldAccept } from '../../core/commands/run';
import { clickOnsets } from '../../core/input/grid';
import { pitchAtPosition } from '../../core/input/staff';
import { writeAt, type WriteArgs } from '../../core/input/write';
import { instrumentOf, keyAt } from '../../core/model/query';
import type { Duration, MusicDocument, Pitch } from '../../core/model/schema';
import { writtenDuration } from '../../core/model/time';
import type { Reason } from '../../core/result';
import { writtenKeyFifths } from '../../core/theory/spelling';
import { clefAt, hitTest, nearestOnset, onsetX } from '../../engraving/hit/hit-map';
import type { EngravedPage } from '../../engraving/types';
import type { Palette } from '../editor/store';

export interface Ghost {
  page: number;
  /** Centre of the head, in page millimetres. */
  x: number;
  y: number;
  /** Top line of the staff and distance between lines, in page millimetres. */
  topLineY: number;
  lineSpacing: number;
  steps: number;
  rest: boolean;
  duration: Duration;
  /** The pitch as shown on the staff, for the label (concert pitch when the score shows it). */
  shown?: Pitch;
  /** Name of the percussion sound, on a drum staff. */
  sound?: string;
  valid: boolean;
  reason?: Reason;
  args: WriteArgs;
}

const noIds = { next: (prefix: string) => `${prefix}?` };

/** The last dry run, so that a move inside the same target does not run the command again. */
let lastCheck: { key: string; doc: MusicDocument; result: { valid: boolean; reason?: Reason } } | undefined;

function check(doc: MusicDocument, args: WriteArgs): { valid: boolean; reason?: Reason } {
  const key = JSON.stringify(args);
  if (lastCheck?.doc === doc && lastCheck.key === key) return lastCheck.result;
  const reason = wouldAccept(doc, writeAt, args, { ids: noIds });
  const result = reason ? { valid: false, reason } : { valid: true };
  lastCheck = { key, doc, result };
  return result;
}

export function computeGhost(
  doc: MusicDocument,
  page: EngravedPage,
  x: number,
  y: number,
  palette: Palette,
): Ghost | undefined {
  const slices = page.slices.map((s) => ({ x: s.x, y: s.y, hits: s.slice.hits.filter((h) => h.kind === 'staff') }));
  const hit = hitTest(slices, x, y);
  if (hit?.kind !== 'staff' || hit.region.tab) return undefined;
  const region = hit.region;
  const placed = page.slices.find((s) => s.slice.hits.includes(region));
  const block = doc.blocks.find((b) => b.id === region.blockId);
  if (!placed || block?.type !== 'score') return undefined;
  const part = block.parts.find((p) => p.id === region.partId);
  const rowIndex = part?.rows.findIndex((r) => r.id === region.rowId) ?? -1;
  const measure = block.measures[region.measureIndex];
  const instrument = part && instrumentOf(doc, part);
  if (!part || rowIndex < 0 || !measure || !instrument) return undefined;

  const voice = part.measures[region.measureIndex]?.rows[rowIndex]?.voices[palette.voice];
  // A new tuplet starts on the grid of its written value; inside a tuplet only its events count.
  const onset = nearestOnset(
    region,
    clickOnsets(voice, region.length, writtenDuration(palette.duration)),
    x - placed.x,
  );
  if (!onset) return undefined;

  const clef = clefAt(region, onset);
  const concertKey = keyAt(block, region.measureIndex).fifths;
  const transposing = instrument.writtenToSounding.semitones % 12 !== 0;
  const concert = block.showConcertPitch && transposing ? instrument.writtenToSounding : undefined;
  const fifths = concert ? concertKey : writtenKeyFifths(concertKey, instrument);
  const steps = palette.rest ? 4 : hit.stepsBelowTop;
  const shown = pitchAtPosition(clef, steps, fifths, palette.accidental);
  const pitch = pitchAtPosition(clef, steps, fifths, palette.accidental, concert);

  const args: WriteArgs = {
    blockId: block.id,
    partId: part.id,
    measureId: measure.id,
    rowId: region.rowId,
    voiceIndex: palette.voice,
    onset,
    duration: palette.duration,
    rest: palette.rest,
  };
  if (!palette.rest && pitch) args.pitch = pitch;
  if (palette.courtesy && !palette.rest) args.courtesy = true;
  if (palette.tuplet) args.tuplet = { ...palette.ratio };
  if (palette.grace && !palette.rest) args.grace = palette.grace;
  const result = pitch || palette.rest ? check(doc, args) : { valid: false };

  const ghost: Ghost = {
    page: page.number,
    x: placed.x + onsetX(region, onset),
    y: placed.y + region.topLineY + (steps * region.lineSpacing) / 2,
    topLineY: placed.y + region.topLineY,
    lineSpacing: region.lineSpacing,
    steps,
    rest: palette.rest,
    duration: palette.duration,
    valid: result.valid,
    args,
  };
  if (result.reason) ghost.reason = result.reason;
  if (instrument.kind === 'percussion' && shown) {
    const sound = instrument.percussionMap?.find(
      (e) => e.position.step === shown.step && e.position.octave === shown.octave,
    );
    if (sound) ghost.sound = sound.key;
  } else if (!palette.rest && shown) ghost.shown = shown;
  return ghost;
}
