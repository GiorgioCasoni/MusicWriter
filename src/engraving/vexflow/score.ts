/**
 * A score block on a strip as wide as the usable area and very tall (engine § 5.1), cut into one slice
 * per system (§ 5.2), with the geometry for clicks (§ 5.4).
 */
import { eventOnsets, measureDurations } from '../../core/model/invariants';
import type { ChordShape, Clef, MusicDocument, ScoreBlock } from '../../core/model/schema';
import {
  type ContinuousBoundary,
  Publication,
  type PublicationPage,
  type EasyScoreComposition,
  type EasyScoreStaveSpec,
} from 'vexflow/bravura';
import type { PageFrame } from '../page-format';
import { svgElement } from '../svg';
import type { HitRegion, Slice, StaffEvent } from '../types';
import { chordDiagram, DIAGRAM_CLEARANCE_SPACES, placeHook, prepareNoteHook, UNITS_PER_SPACE } from './marks';
import { setUpVexFlow } from './setup';
import { baseEventId, buildScoreSpec, type ScoreSpec, TAB_SUFFIX } from './spec';

/** Height of the strip: taller strips are rendered as several pages, which are all used. */
const STRIP_HEIGHT_MM = 5000;
const STRIP_MARGIN_MM = 2;

export class EngravingStructureError extends Error {}

export interface ScoreLayoutOptions {
  doc: MusicDocument;
  block: ScoreBlock;
  frame: PageFrame;
  /** In the DOM and not `display: none`, so that VexFlow can measure (engine § 5.1). */
  host: HTMLElement;
  /** Space before the first system. */
  gapBeforeMm: number;
  /** Lays every measure on one system and numbers the measures from this index (partial layout). */
  oneSystemFrom?: number;
}

/** Space between the ink of two systems, as a share of the staff size. */
const SYSTEM_GAP = 0.55;

/** Native VexFlow units to millimetres on the strip: x_mm = tx + k·x. */
interface Transform {
  tx: number;
  ty: number;
  k: number;
}

export function engraveScore(options: ScoreLayoutOptions): Slice[] {
  const { doc, block, frame, host } = options;
  setUpVexFlow();
  const score = buildScoreSpec(doc, block);
  if (options.oneSystemFrom !== undefined) keepOnOneSystem(score, block.measures.length);
  const unitsPerMm = (4 * UNITS_PER_SPACE) / frame.staffSizeMm;
  reserveRoom(score, doc.shapes, frame);
  let composition: EasyScoreComposition | undefined;
  const spec = {
    ...score.spec,
    engraving: {
      prepareNote: prepareNoteHook(score),
      place: placeHook({
        score,
        shapes: doc.shapes,
        unitsPerMm,
        capture: (c) => {
          composition = c;
        },
      }),
    },
  };
  const target = host.ownerDocument.createElement('div');
  host.append(target);
  try {
    const result = new Publication(spec).render(target, {
      paper: { width: frame.contentWidthMm, height: STRIP_HEIGHT_MM },
      margins: { top: STRIP_MARGIN_MM, right: 0, bottom: STRIP_MARGIN_MM, left: 0 },
      staffSize: frame.staffSizeMm,
      pageNumbers: false,
      maxExtraGap: 0,
    });
    const finalComposition = composition;
    if (!finalComposition) throw new EngravingStructureError('VexFlow did not report its composition');
    const slices: Slice[] = [];
    for (const page of result.pages) slices.push(...pageSlices(page, score, finalComposition, block, frame));
    const offset = options.oneSystemFrom ?? 0;
    if (offset > 0) {
      for (const slice of slices) for (const hit of slice.hits) if (hit.kind === 'staff') hit.measureIndex += offset;
    }
    slices.forEach((slice, i) => {
      slice.gapBeforeMm = i === 0 ? options.gapBeforeMm : frame.staffSizeMm * SYSTEM_GAP;
    });
    return slices;
  } finally {
    target.remove();
  }
}

/** No system break between the measures: a partial layout redraws exactly one system. */
function keepOnOneSystem(score: ScoreSpec, count: number): void {
  const continuous = score.spec.continuous as { boundaries?: ContinuousBoundary[] } | undefined;
  if (!continuous) return;
  const boundaries = [...(continuous.boundaries ?? [])];
  for (let measure = 2; measure <= count; measure++) {
    const index = boundaries.findIndex((b) => b.measure === measure);
    const existing = boundaries[index];
    if (existing) boundaries[index] = { ...existing, breakBefore: 'keep' };
    else boundaries.push({ measure, breakBefore: 'keep' });
  }
  continuous.boundaries = boundaries;
}

/** Room above the staves for diagrams and tempo marks: VexFlow's placed ink does not reserve any. */
function reserveRoom(score: ScoreSpec, shapes: readonly ChordShape[], frame: PageFrame): void {
  const spaceMm = frame.staffSizeMm / 4;
  const room = new Map<string, number>();
  for (const extra of score.extras) {
    if (extra.kind !== 'chordDiagram') continue;
    const shape = shapes.find((s) => s.id === extra.shapeId);
    const info = score.events.get(extra.note);
    if (!shape || !info) continue;
    // Above the first staff the slice grows to the ink; between staves the room must be reserved.
    if (info.stave === score.staves[0]) continue;
    const spaces = chordDiagram(shape).height / spaceMm + DIAGRAM_CLEARANCE_SPACES - 2;
    room.set(info.stave.id, Math.max(room.get(info.stave.id) ?? 0, spaces));
  }
  const staves = score.spec.staves as EasyScoreStaveSpec[];
  for (const [id, spaces] of room) {
    const stave = staves.find((s) => s.id === id) as { spaceAbove?: number } | undefined;
    if (stave) stave.spaceAbove = Math.ceil(spaces);
  }
}

/** One `<g transform>` per system, in the order of `page.systems` (engine § 5.2). */
function systemGroups(page: PublicationPage): SVGGElement[] {
  const groups = [...page.svg.children].filter(
    (e): e is SVGGElement => e.tagName === 'g' && e.hasAttribute('transform'),
  );
  if (groups.length !== page.systems.length) {
    throw new EngravingStructureError(
      `VexFlow SVG structure changed: ${groups.length} groups for ${page.systems.length} systems`,
    );
  }
  return groups;
}

const TRANSLATE_SCALE = /^translate\(([-\d.e]+)[ ,]+([-\d.e]+)\)\s*scale\(([-\d.e]+)\)$/;
const TRANSLATE = /^translate\(([-\d.e]+)[ ,]+([-\d.e]+)\)$/;

/** Reads the system transform: an outer `translate scale` and, inside, a second `translate` (engine § 5.4). */
export function systemTransform(group: SVGGElement): Transform {
  const outer = TRANSLATE_SCALE.exec(group.getAttribute('transform') ?? '');
  if (!outer)
    throw new EngravingStructureError(`Unexpected system transform: ${group.getAttribute('transform') ?? ''}`);
  const [tx, ty, k] = [Number(outer[1]), Number(outer[2]), Number(outer[3])];
  const inner = [...group.children].find((c) => c.tagName === 'g' && c.hasAttribute('transform'));
  const shift = TRANSLATE.exec(inner?.getAttribute('transform') ?? 'translate(0,0)');
  if (!shift) throw new EngravingStructureError('Unexpected inner system transform');
  return { tx: tx + k * Number(shift[1]), ty: ty + k * Number(shift[2]), k };
}

function pageSlices(
  page: PublicationPage,
  score: ScoreSpec,
  composition: EasyScoreComposition,
  block: ScoreBlock,
  frame: PageFrame,
): Slice[] {
  const groups = systemGroups(page);
  const svgRect = page.svg.getBoundingClientRect();
  const viewBox = page.svg.viewBox.baseVal;
  const mmPerPx = viewBox.width / svgRect.width;
  const doc = page.svg.ownerDocument;

  return page.systems.map((system, index) => {
    const group = groups[index];
    if (!group) throw new EngravingStructureError('Missing system group');
    const ink = group.getBoundingClientRect();
    const inkTop = (ink.top - svgRect.top) * mmPerPx + viewBox.y;
    const inkBottom = (ink.bottom - svgRect.top) * mmPerPx + viewBox.y;
    const top = Math.min(system.y, inkTop);
    const bottom = Math.max(system.y + system.height, inkBottom);
    const transform = systemTransform(group);

    const wrapper = svgElement(doc, 'g', { transform: `translate(0 ${-top})` });
    wrapper.append(group);
    const holder = svgElement(doc, 'g', { 'data-block': block.id });
    holder.append(wrapper);

    const hits: HitRegion[] = [];
    const measures = new Set(system.measures);
    for (const occurrence of page.heads.occurrences) {
      if (!measures.has(occurrence.measure) || occurrence.role === 'mark') continue;
      const centreY = occurrence.bounds.y + occurrence.bounds.h / 2;
      if (centreY < top || centreY > bottom) continue;
      const info = score.events.get(occurrence.sourceEvent);
      if (!info) continue;
      const head = typeof occurrence.sourceHead === 'number' ? occurrence.sourceHead : undefined;
      const note = head !== undefined ? info.notes[head] : undefined;
      const noteIndex = note ? info.event.notes.findIndex((n) => n.id === note.id) : -1;
      hits.push({
        kind: 'head',
        blockId: block.id,
        eventId: baseEventId(occurrence.sourceEvent),
        ...(noteIndex >= 0 ? { noteIndex } : {}),
        onTab: occurrence.sourceEvent.endsWith(TAB_SUFFIX),
        bounds: { ...occurrence.bounds, y: occurrence.bounds.y - top },
      });
    }
    hits.push(...staffRegions(system.measures, score, composition, block, transform, top));
    const lastMeasure = block.measures[(system.measures[system.measures.length - 1] ?? 1) - 1];
    const slice: Slice = {
      blockId: block.id,
      heightMm: bottom - top,
      gapBeforeMm: frame.staffSizeMm * SYSTEM_GAP,
      keepWithNext: false,
      svg: holder,
      hits,
    };
    if (lastMeasure?.breakAfter === 'page') slice.breakAfter = 'page';
    return slice;
  });
}

/** Lines, measures and event positions of each staff, in millimetres (engine § 5.4). */
function staffRegions(
  measures: readonly number[],
  score: ScoreSpec,
  composition: EasyScoreComposition,
  block: ScoreBlock,
  t: Transform,
  top: number,
): HitRegion[] {
  const regions: HitRegion[] = [];
  const lengths = measureDurations(block.measures);
  const X = (x: number): number => t.tx + t.k * x;
  const Y = (y: number): number => t.ty + t.k * y - top;
  for (const measure of measures) {
    const m = measure - 1;
    score.staves.forEach((info, staffIndex) => {
      const stave = composition.staves[m]?.[staffIndex];
      if (!stave) return;
      const part = block.parts.find((p) => p.id === info.partId);
      const row = part?.measures[m]?.rows[info.rowIndex];
      const length = lengths[m] ?? [1, 1];
      const events: StaffEvent[] = [];
      let startClef: Clef | undefined;
      for (const [voiceIndex, voice] of (row?.voices ?? []).entries()) {
        const onsets = eventOnsets(voice, length);
        for (const [i, event] of voice.events.entries()) {
          const vexId = event.id + (info.tab ? TAB_SUFFIX : '');
          const clef = score.events.get(vexId)?.clef ?? 'treble';
          if (voiceIndex === 0 && i === 0) startClef = clef;
          if (event.type === 'space') continue;
          try {
            events.push({
              eventId: event.id,
              x: X(composition.getNote(vexId).getAbsoluteX()),
              voiceIndex,
              onset: onsets[i] ?? [0, 1],
              clef,
              fullMeasureRest: event.fullMeasureRest === true,
            });
          } catch {
            // Notes VexFlow cannot return are left out: a click there still finds the measure.
          }
        }
      }
      events.sort((a, b) => a.x - b.x);
      const topLine = stave.getYForLine(0);
      const spacing = stave.getSpacingBetweenLines();
      const bottomLine = topLine + spacing * (info.lines - 1);
      regions.push({
        kind: 'staff',
        blockId: block.id,
        partId: info.partId,
        rowId: info.rowId,
        measureIndex: m,
        tab: info.tab,
        bounds: { x: X(stave.getX()), y: Y(topLine), w: t.k * stave.getWidth(), h: t.k * (bottomLine - topLine) },
        topLineY: Y(topLine),
        lineSpacing: t.k * spacing,
        lines: info.lines,
        events,
        noteStartX: X(stave.getNoteStartX()),
        noteEndX: X(stave.getNoteEndX()),
        clef: startClef ?? (info.tab ? 'treble' : (part?.rows[info.rowIndex]?.clef ?? 'treble')),
        length,
      });
    });
  }
  return regions;
}
