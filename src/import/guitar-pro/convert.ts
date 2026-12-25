/**
 * A Guitar Pro score, as alphaTab reads it, to a new document of ours (GPI-1, GPI-2), with the report
 * of what was left out or simplified (GPI-3). The correspondences are in data model § 4.8.
 */
import type { model } from '@coderline/alphatab/core';
import { DEFAULT_PAGE } from '../../core/model/new-document';
import { measureDurations, nextEventInVoice, tieTarget } from '../../core/model/invariants';
import {
  type Clef,
  type Fraction,
  FORMAT_VERSION,
  type MeasureInfo,
  type MusicDocument,
  type ScoreBlock,
  type Span,
} from '../../core/model/schema';
import { compare, type Meter } from '../../core/model/time';
import { writtenKeyFifths } from '../../core/theory/spelling';
import type { ImportIssue, ImportTexts } from '../issues';
import { Shapes } from './chords';
import { Ids, IssueLog } from './collect';
import { convertBar, onsetsOf, PartState, type PendingSpan } from './events';
import { clefOf, planParts } from './instruments';
import { convertMeasures } from './measures';

export type ConvertResult = { ok: true; doc: MusicDocument; issues: ImportIssue[] } | { ok: false; failure: 'empty' };

export function convertScore(score: model.Score, texts: ImportTexts): ConvertResult {
  const ids = new Ids();
  const log = new IssueLog();
  const docId = ids.next('doc');
  const blockId = ids.next('b');
  const plans = planParts(score, ids, log, texts);
  if (plans.length === 0 || score.masterBars.length === 0) return { ok: false, failure: 'empty' };
  const measures = convertMeasures(score, ids, log);
  const lengths = measureDurations(measures);
  const meters = metersOf(measures);
  const shapes = new Shapes(ids);
  const spans: Span[] = [];

  for (const plan of plans) {
    const state = new PartState(plan, log);
    const fretted = plan.instrument.kind === 'fretted';
    const clefs: Clef[] = plan.part.rows.map((r) => r.clef);
    plan.part.measures = measures.map((info, mi) => {
      const concert = keyAt(measures, mi);
      const writtenFifths =
        plan.instrument.kind === 'percussion' ? 0 : clampFifths(writtenKeyFifths(concert, plan.instrument));
      return {
        rows: plan.staves.map((staff, row) => {
          const bar = staff.bars[mi];
          const rowMeasure = convertBar(
            {
              ids,
              shapes,
              state,
              measure: mi,
              row,
              length: lengths[mi] ?? [1, 1],
              meter: meters[mi] ?? { beats: 4, beatType: 4 },
              writtenFifths,
            },
            bar,
          );
          if (bar?.simileMark) state.issue('simile', mi);
          if (bar && bar.sustainPedals.length > 0) state.issue('pedal', mi);
          const clef = clefOf(staff, fretted, bar);
          const first = rowMeasure.voices[0]?.events[0];
          if (mi > 0 && bar && clef !== clefs[row] && first && !fretted) {
            rowMeasure.clefChanges.push({ beforeEventId: first.id, clef });
            clefs[row] = clef;
          }
          return rowMeasure;
        }),
      };
    });
    state.closeRuns();
    removeBrokenTies(plan.part.measures, state);
    spans.push(...resolveSpans(plan.part.measures, lengths, state, ids));
  }

  const block: ScoreBlock = {
    id: blockId,
    type: 'score',
    measures,
    parts: plans.map((p) => p.part),
    groups: [],
    spans,
    showMeasureNumbers: true,
    showConcertPitch: false,
  };
  const doc: MusicDocument = {
    formatVersion: FORMAT_VERSION,
    id: docId,
    meta: {
      title: score.title.trim(),
      subtitle: score.subTitle.trim(),
      // A tab usually names the artist and no composer: the artist then goes where the composer would.
      composer: score.music.trim() || score.artist.trim(),
      lyricist: score.words.trim(),
      arranger: '',
      copyright: score.copyright.trim(),
    },
    page: structuredClone(DEFAULT_PAGE),
    instruments: plans.map((p) => p.instrument),
    shapes: shapes.list,
    blocks: [block],
  };
  return { ok: true, doc, issues: log.list() };
}

const clampFifths = (fifths: number): number => Math.max(-7, Math.min(7, fifths));

function keyAt(measures: readonly MeasureInfo[], index: number): number {
  for (let i = index; i >= 0; i--) {
    const key = measures[i]?.key;
    if (key) return key.fifths;
  }
  return 0;
}

function metersOf(measures: readonly MeasureInfo[]): Meter[] {
  let meter: Meter = { beats: 4, beatType: 4 };
  return measures.map((m) => {
    if (m.time) meter = { beats: m.time.beats, beatType: m.time.beatType };
    return meter;
  });
}

type PartMeasures = ScoreBlock['parts'][number]['measures'];

/** A tie needs the same pitch on the same string in the next event of its voice (data model § 4.3, rule 6). */
function removeBrokenTies(measures: PartMeasures, state: PartState): void {
  measures.forEach((m, mi) => {
    m.rows.forEach((row, ri) => {
      row.voices.forEach((voice, vi) => {
        voice.events.forEach((event, ei) => {
          const next = nextEventInVoice(measures, mi, ri, vi, ei);
          for (const note of event.notes) {
            if (!note.tieToNext) continue;
            const target = tieTarget(note, next);
            // A dead note has no pitch to hold: a tie between it and a sounding note cannot be written.
            if (!target || Boolean(target.dead) !== Boolean(note.dead)) {
              delete note.tieToNext;
              state.issue('tie', mi);
            }
          }
        });
      });
    });
  });
}

/** Spans whose two ends are still there, in time order and, for hammer-ons and slides, on one string. */
function resolveSpans(measures: PartMeasures, lengths: readonly Fraction[], state: PartState, ids: Ids): Span[] {
  const place = new Map<string, { measure: number; onset: Fraction }>();
  const strings = new Map<string, { event: string; string: number | undefined }>();
  measures.forEach((m, mi) => {
    m.rows.forEach((row) => {
      row.voices.forEach((voice) => {
        const onsets = onsetsOf(voice, lengths[mi] ?? [1, 1]);
        voice.events.forEach((event, ei) => {
          place.set(event.id, { measure: mi, onset: onsets[ei] ?? [0, 1] });
          for (const note of event.notes) strings.set(note.id, { event: event.id, string: note.string });
        });
      });
    });
  });
  const seen = new Set<string>();
  const spans: Span[] = [];
  const ok = (s: PendingSpan): boolean => {
    const a = place.get(s.from);
    const z = place.get(s.to);
    if (!a || !z) return false;
    const single = s.from === s.to && (s.kind === 'palmMute' || s.kind === 'letRing');
    if (!single && (a.measure > z.measure || (a.measure === z.measure && compare(a.onset, z.onset) >= 0))) return false;
    if (s.kind === 'hammerPull' || s.kind === 'slide') {
      const fa = strings.get(s.fromNote ?? '');
      const fz = strings.get(s.toNote ?? '');
      return !!fa && !!fz && fa.event === s.from && fz.event === s.to && fa.string === fz.string;
    }
    return true;
  };
  for (const s of state.pending) {
    // Slurs of a chord join the same two events: one is enough.
    const key = s.kind === 'slur' ? `slur/${s.from}/${s.to}` : `${s.kind}/${s.from}/${s.to}/${s.fromNote ?? ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (!ok(s)) {
      state.issue('spanBroken', s.measure);
      continue;
    }
    const span: Span = { id: ids.next('sp'), kind: s.kind, fromEventId: s.from, toEventId: s.to, side: 'auto' };
    if (s.fromNote !== undefined) span.fromNoteId = s.fromNote;
    if (s.toNote !== undefined) span.toNoteId = s.toNote;
    spans.push(span);
  }
  return spans;
}
