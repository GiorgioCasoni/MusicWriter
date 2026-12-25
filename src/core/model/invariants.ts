/**
 * Model rules that the zod schema cannot express (data model § 4.3).
 * `checkDocument` must return [] for every saved document and for every document produced by a command.
 */
import { pitchToMidi, samePitch, soundingMidi } from './pitch';
import type {
  ChordShape,
  Fraction,
  Instrument,
  MeasureInfo,
  MusicDocument,
  MusicEvent,
  Note,
  RowMeasure,
  ScoreBlock,
  Span,
  Voice,
} from './schema';
import { add, compare, equals, fraction, mul, sum, writtenDuration, ZERO } from './time';

export interface Issue {
  path: string;
  message: string;
}

/**
 * Actual length of every event of a voice, tuplets included. A whole-measure rest lasts
 * `measureLength` whatever its written duration.
 */
/** Spans that may start and end on the same event: palm mute and let ring over one note (TAB-8). */
export const SINGLE_EVENT_SPANS: ReadonlySet<Span['kind']> = new Set(['palmMute', 'letRing']);

export function eventDurations(voice: Voice, measureLength?: Fraction): Fraction[] {
  const only = voice.events[0];
  if (measureLength && voice.events.length === 1 && only?.fullMeasureRest) return [measureLength];
  const result = voice.events.map((e) => writtenDuration(e.duration));
  for (const t of voice.tuplets) {
    const first = voice.events.findIndex((e) => e.id === t.firstEventId);
    if (first < 0) continue;
    for (let i = first; i < Math.min(first + t.eventCount, result.length); i++) {
      const written = result[i];
      if (written) result[i] = mul(written, [t.normal, t.actual]);
    }
  }
  return result;
}

export const voiceDuration = (voice: Voice, measureLength?: Fraction): Fraction =>
  sum(eventDurations(voice, measureLength));

/** Start of every event of a voice, from the beginning of the measure. */
export function eventOnsets(voice: Voice, measureLength?: Fraction): Fraction[] {
  let position = ZERO;
  return eventDurations(voice, measureLength).map((d) => {
    const onset = position;
    position = add(position, d);
    return onset;
  });
}

/** Length of every measure, carrying the time signature forward. */
export function measureDurations(measures: readonly MeasureInfo[]): Fraction[] {
  let time: Fraction = [1, 1];
  return measures.map((m) => {
    if (m.time) time = fraction(m.time.beats, m.time.beatType);
    return m.actualDuration ? fraction(m.actualDuration[0], m.actualDuration[1]) : time;
  });
}

/** The event that follows `eventIndex` in the same voice, possibly in the next measure (rule 6). */
export function nextEventInVoice(
  measures: readonly { rows: RowMeasure[] }[],
  measureIndex: number,
  rowIndex: number,
  voiceIndex: number,
  eventIndex: number,
): MusicEvent | undefined {
  const voice = measures[measureIndex]?.rows[rowIndex]?.voices[voiceIndex];
  const sameMeasure = voice?.events[eventIndex + 1];
  if (sameMeasure) return sameMeasure;
  return measures[measureIndex + 1]?.rows[rowIndex]?.voices[voiceIndex]?.events[0];
}

/** The note that `note` is tied to in `next`: same pitch and same string (rule 6). */
export const tieTarget = (note: Note, next: MusicEvent | undefined): Note | undefined =>
  next?.type === 'notes'
    ? next.notes.find((n) => samePitch(n.pitch, note.pitch) && n.string === note.string)
    : undefined;

const graphemes = new Intl.Segmenter('en', { granularity: 'grapheme' });

/** Positions (UTF-16 units) where a chord may be anchored: grapheme boundaries, or past the end. */
export function isAnchorBoundary(text: string, at: number): boolean {
  if (at >= text.length) return true;
  for (const { index } of graphemes.segment(text)) {
    if (index === at) return true;
    if (index > at) return false;
  }
  return false;
}

export function checkDocument(doc: MusicDocument): Issue[] {
  const issues: Issue[] = [];
  const report = (path: string, message: string): void => {
    issues.push({ path, message });
  };

  // Rule 3: unique ids.
  const ids = new Set<string>();
  const visit = (value: unknown, path: string): void => {
    if (Array.isArray(value)) {
      value.forEach((v, i) => {
        visit(v, `${path}[${i}]`);
      });
    } else if (value && typeof value === 'object') {
      for (const [k, v] of Object.entries(value)) {
        if (k === 'id' && typeof v === 'string') {
          if (ids.has(v)) report(`${path}.id`, `duplicate id: ${v}`);
          ids.add(v);
        } else visit(v, path ? `${path}.${k}` : k);
      }
    }
  };
  visit(doc, '');

  const instruments = new Map(doc.instruments.map((i) => [i.id, i]));
  const shapes = new Set(doc.shapes.map((s) => s.id));
  const checkShape = (id: string | undefined, path: string): void => {
    if (id !== undefined && !shapes.has(id)) report(path, `missing chord shape: ${id}`);
  };

  doc.instruments.forEach((i, n) => {
    if ((i.kind === 'fretted') !== (i.fretted !== undefined)) {
      report(`instruments[${n}]`, "'fretted' is for fretted instruments only, and they need it");
    }
    if (i.fretted && i.fretted.capo >= i.fretted.frets)
      report(`instruments[${n}].fretted`, 'the capo must be on the neck');
    if ((i.kind === 'percussion') !== (i.percussionMap !== undefined)) {
      report(`instruments[${n}]`, "'percussionMap' is for percussion only, and percussion needs it");
    }
  });

  doc.shapes.forEach((s, n) => {
    for (const issue of shapeIssues(s)) report(`shapes[${n}].${issue.field}`, issue.message);
  });

  doc.blocks.forEach((b, n) => {
    const path = `blocks[${n}]`;
    if (b.type === 'score') checkScore(b, path);
    if (b.type === 'diagrams') {
      b.items.forEach((it, i) => {
        checkShape(it.shapeId, `${path}.items[${i}]`);
      });
    }
    if (b.type === 'lyrics') {
      b.sections.forEach((s) => {
        s.lines.forEach((l) => {
          l.chords.forEach((c, i) => {
            const chordPath = `${path}.${l.id}.chords[${i}]`;
            checkShape(c.shapeId, chordPath);
            const previous = l.chords[i - 1];
            if (previous !== undefined && previous.at >= c.at) report(chordPath, 'chords out of order or overlapping');
            if (!isAnchorBoundary(l.text, c.at)) report(chordPath, 'chord anchored inside a character');
          });
        });
      });
    }
    if (b.type === 'progression') {
      b.measures.forEach((m, i) => {
        m.chords.forEach((c) => {
          checkShape(c.shapeId, `${path}.measures[${i}]`);
        });
        if (m.chords.reduce((a, c) => a + c.beats, 0) !== b.time.beats) {
          report(`${path}.measures[${i}]`, 'chord beats do not fill the measure');
        }
      });
    }
  });
  return issues;

  function checkScore(b: ScoreBlock, path: string): void {
    if (!b.measures[0]?.time || !b.measures[0].key)
      report(`${path}.measures[0]`, 'the first measure must declare time and key');
    const lengths = measureDurations(b.measures);
    const partIds = b.parts.map((p) => p.id);
    /** Part, measure index and onset of every event: spans must go forwards inside one part. */
    const eventPlace = new Map<string, { part: string; measure: number; onset: Fraction }>();
    const noteInfo = new Map<string, { event: string; string: number | undefined }>();

    b.parts.forEach((part, pi) => {
      const pp = `${path}.parts[${pi}]`;
      const instrument = instruments.get(part.instrumentId);
      if (!instrument) {
        report(pp, `missing instrument: ${part.instrumentId}`);
        return;
      }
      if (part.view !== 'staff' && instrument.kind !== 'fretted')
        report(`${pp}.view`, 'tablature needs a fretted instrument');
      if (part.view !== 'staff' && part.rows.length !== 1) report(`${pp}.rows`, 'tablature allows one logical staff');
      if (part.measures.length !== b.measures.length) report(`${pp}.measures`, 'measure count differs from the block');
      part.measures.forEach((m, mi) => {
        if (m.rows.length !== part.rows.length) report(`${pp}.measures[${mi}]`, 'staff count differs from the part');
        m.rows.forEach((row, ri) => {
          const eventIds = new Set(row.voices.flatMap((v) => v.events.map((e) => e.id)));
          row.clefChanges.forEach((c) => {
            if (!eventIds.has(c.beforeEventId))
              report(`${pp}.measures[${mi}].rows[${ri}]`, 'clef change without event');
          });
          row.voices.forEach((voice, vi) => {
            const vp = `${pp}.measures[${mi}].rows[${ri}].voices[${vi}]`;
            const expected = lengths[mi];
            checkVoice(voice, vp, vi, expected);
            const onsets = eventOnsets(voice, expected);
            voice.events.forEach((e, ei) => {
              eventPlace.set(e.id, { part: part.id, measure: mi, onset: onsets[ei] ?? ZERO });
              checkEvent(e, `${vp}.${e.id}`, vi, instrument, noteInfo);
              e.notes.forEach((note) => {
                if (note.tieToNext && !tieTarget(note, nextEventInVoice(part.measures, mi, ri, vi, ei))) {
                  report(`${vp}.${e.id}.${note.id}`, 'tie without the same pitch on the same string in the next event');
                }
              });
            });
          });
        });
      });
    });

    b.groups.forEach((g, i) => {
      const a = partIds.indexOf(g.firstPartId);
      if (a < 0 || partIds.indexOf(g.lastPartId) < a) report(`${path}.groups[${i}]`, 'invalid part range');
    });
    b.spans.forEach((s, i) => {
      const sp = `${path}.spans[${i}]`;
      const from = eventPlace.get(s.fromEventId);
      const to = eventPlace.get(s.toEventId);
      if (!from || !to || from.part !== to.part) {
        report(sp, 'both ends must exist in the same part');
        return;
      }
      const single = s.fromEventId === s.toEventId && SINGLE_EVENT_SPANS.has(s.kind);
      if (
        !single &&
        (from.measure > to.measure || (from.measure === to.measure && compare(from.onset, to.onset) >= 0))
      ) {
        report(sp, 'a span must go forwards in time');
      }
      if (s.kind === 'hammerPull' || s.kind === 'slide') {
        const a = noteInfo.get(s.fromNoteId ?? '');
        const z = noteInfo.get(s.toNoteId ?? '');
        if (!a || !z || a.event !== s.fromEventId || z.event !== s.toEventId)
          report(sp, 'the two linked notes are needed');
        else if (a.string !== z.string) report(sp, 'the two notes must be on the same string');
      }
    });
  }

  function checkVoice(voice: Voice, vp: string, vi: number, expected: Fraction | undefined): void {
    const total = voiceDuration(voice, expected);
    if (expected && !equals(total, expected)) report(vp, `length ${total.join('/')} instead of ${expected.join('/')}`);
    const inTuplet = new Set<string>();
    voice.tuplets.forEach((t) => {
      const first = voice.events.findIndex((e) => e.id === t.firstEventId);
      if (first < 0 || first + t.eventCount > voice.events.length) {
        report(vp, `tuplet ${t.id} outside the voice`);
        return;
      }
      if (t.actual < 2) report(vp, `tuplet ${t.id} needs at least two notes`);
      for (const e of voice.events.slice(first, first + t.eventCount)) {
        if (inTuplet.has(e.id)) report(vp, `tuplets overlap on ${e.id}`);
        inTuplet.add(e.id);
      }
    });
    voice.events.forEach((e) => {
      if (!e.fullMeasureRest) return;
      if (e.type !== 'rest' || voice.events.length !== 1 || voice.tuplets.length > 0) {
        report(`${vp}.${e.id}`, 'a whole-measure rest is the only event of its voice');
      }
      if (e.duration.base !== 1 || e.duration.dots !== 0)
        report(`${vp}.${e.id}`, 'a whole-measure rest is stored as a whole note');
    });
    if (vi === 0 && voice.events.length === 0) report(vp, 'voice 1 cannot be empty');
  }

  function checkEvent(
    e: MusicEvent,
    ep: string,
    vi: number,
    instrument: Instrument,
    noteInfo: Map<string, { event: string; string: number | undefined }>,
  ): void {
    if ((e.type === 'notes') !== e.notes.length > 0) report(ep, "only 'notes' events contain notes, at least one");
    if (e.type === 'space' && vi === 0) report(ep, "voice 1 cannot contain 'space'");
    checkShape(e.chord?.shapeId, `${ep}.chord`);
    const strings = new Set<number>();
    e.notes.forEach((note) => {
      noteInfo.set(note.id, { event: e.id, string: note.string });
      const np = `${ep}.${note.id}`;
      if (instrument.kind === 'percussion' && !instrument.percussionMap?.some((k) => k.key === note.percussionKey)) {
        report(np, 'missing or unknown percussionKey');
      }
      if (instrument.kind !== 'fretted' || !instrument.fretted) {
        if (note.string !== undefined || note.fret !== undefined)
          report(np, 'string and fret not allowed on this instrument');
        return;
      }
      const { tuning, capo, frets } = instrument.fretted;
      if (note.string === undefined || note.fret === undefined) {
        report(np, 'string and fret are required');
        return;
      }
      const open = tuning[note.string - 1];
      if (open === undefined || note.fret > frets - capo) {
        report(np, 'string or fret outside the instrument');
        return;
      }
      // Rule 5: one note per string in an event.
      if (strings.has(note.string)) report(np, `two notes on string ${note.string}`);
      strings.add(note.string);
      const actual = open + capo + note.fret;
      if (soundingMidi(note.pitch, instrument) !== actual) {
        report(np, `pitch and fret disagree (${soundingMidi(note.pitch, instrument)} and ${actual})`);
      }
    });
  }
}

/**
 * What is wrong inside one chord shape: frets that the diagram does not show, barres outside the strings,
 * keys outside the keyboard drawn. Also used to refuse a shape before it enters the document.
 */
export function shapeIssues(s: ChordShape): { field: string; message: string }[] {
  const issues: { field: string; message: string }[] = [];
  if (s.kind === 'keyboard') {
    const first = (s.firstOctave + 1) * 12;
    for (const note of s.notes) {
      const midi = pitchToMidi(note);
      if (midi < first || midi > first + s.octaves * 12)
        issues.push({ field: 'notes', message: 'key outside the keyboard drawn' });
    }
    return issues;
  }
  if (s.frets.length !== s.tuning.length) issues.push({ field: 'frets', message: 'one value per string is needed' });
  if (s.fingers && s.fingers.length !== s.tuning.length)
    issues.push({ field: 'fingers', message: 'one value per string is needed' });
  for (const f of s.frets) {
    if (typeof f === 'number' && f > 0 && (f < s.firstFret || f >= s.firstFret + s.visibleFrets)) {
      issues.push({ field: 'frets', message: `fret ${f} outside the visible frets` });
    }
  }
  for (const b of s.barres) {
    if (b.firstString >= b.lastString || b.lastString > s.tuning.length) {
      issues.push({ field: 'barres', message: 'invalid barre strings' });
    } else if (b.fret < s.firstFret || b.fret >= s.firstFret + s.visibleFrets) {
      issues.push({ field: 'barres', message: `barre at fret ${b.fret} outside the visible frets` });
    }
  }
  return issues;
}
