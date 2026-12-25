/**
 * From a score block to the sounds that play it (architecture § 3.8, PLY-3). Pure: it reads the document
 * and returns times as exact fractions of a whole note from the start of the performance; `tempo.ts`
 * turns them into seconds. The cursor, the metronome and the MIDI file all start from here.
 */
import { eventDurations, eventOnsets, measureDurations } from '../model/invariants';
import { pitchToMidi } from '../model/pitch';
import { instrumentOf, meterAt } from '../model/query';
import type { Fraction, Instrument, MusicDocument, MusicEvent, Part, ScoreBlock } from '../model/schema';
import {
  add,
  beatLength,
  compare,
  equals,
  fraction,
  less,
  lessOrEqual,
  meterLength,
  min,
  mul,
  sub,
  ZERO,
} from '../model/time';
import { playOrder } from './repeats';
import { DEFAULT_TEMPO, type TempoChange } from './tempo';

export interface PlayedMeasure {
  measureIndex: number;
  pass: number;
  start: Fraction;
  length: Fraction;
}

export interface PerformedNote {
  partId: string;
  eventId: string;
  /** Absent for grace notes, which have no id of their own. */
  noteId: string | undefined;
  /** Sounding pitch, or the drum sound for percussion. */
  midi: number;
  /** 1 to 127. */
  velocity: number;
  start: Fraction;
  length: Fraction;
  /**
   * How the pitch moves while the note sounds (PLY-6): bends and slides. Points in order, each at a share of
   * the note's length (0 to 1), in semitones from `midi`; straight lines between them, the last one held.
   */
  bend?: BendPoint[];
  /** A slight, regular wavering of the pitch (PLY-6). */
  vibrato?: boolean;
}

export interface BendPoint {
  at: Fraction;
  semitones: number;
}

/** A moment where at least one event starts: where the cursor goes (PLY-2). */
export interface CursorStep {
  at: Fraction;
  measureIndex: number;
  pass: number;
  /** Onset in the measure, as written. */
  onset: Fraction;
  eventIds: string[];
}

export interface Click {
  at: Fraction;
  /** The first beat of the measure. */
  accent: boolean;
}

export interface Performance {
  blockId: string;
  measures: PlayedMeasure[];
  /** Sorted by start. */
  notes: PerformedNote[];
  /** Sorted; the first is at 0. */
  tempos: TempoChange[];
  steps: CursorStep[];
  /** The beats of the metronome (PLY-5), whether or not it is on. */
  clicks: Click[];
  end: Fraction;
}

/** Velocity of each dynamic mark on a fixed scale. */
export const DYNAMIC_LEVELS = { ppp: 16, pp: 33, p: 49, mp: 64, mf: 80, f: 96, ff: 112, fff: 127 } as const;
const LADDER: readonly number[] = Object.values(DYNAMIC_LEVELS);
/** The level before any mark. */
export const DEFAULT_LEVEL: number = DYNAMIC_LEVELS.mf;

/** Palm mute: shorter and softer. */
const PALM_MUTE_GATE: Fraction = [1, 2];
const PALM_MUTE_VELOCITY = 0.75;

/** The pitch curve of a written bend; quarter tones become semitones. */
function bendCurve(bend: NonNullable<MusicEvent['notes'][number]['bend']>): BendPoint[] {
  const top = bend.quarterTones / 2;
  switch (bend.kind) {
    case 'bend':
      return [
        { at: ZERO, semitones: 0 },
        { at: [1, 2], semitones: top },
      ];
    case 'bendRelease':
      return [
        { at: ZERO, semitones: 0 },
        { at: [1, 3], semitones: top },
        { at: [2, 3], semitones: top },
        { at: [1, 1], semitones: 0 },
      ];
    case 'preBend':
      return [{ at: ZERO, semitones: top }];
  }
}

/** A grace note takes at most a thirty-second from the note it ornaments. */
const GRACE_LENGTH: Fraction = [1, 32];

interface Mark {
  at: Fraction;
  /** The level from here on. */
  level?: number;
  /** The level of this event only (sfz, fp). */
  only?: number;
  eventId?: string;
}

/** A pause added by a fermata: `extra` whole notes after the score time `at`. */
interface Hold {
  at: Fraction;
  extra: Fraction;
}

const markOf = (event: MusicEvent, at: Fraction): Mark | undefined => {
  switch (event.dynamic) {
    case undefined:
      return undefined;
    case 'sfz':
      return { at, only: DYNAMIC_LEVELS.ff, eventId: event.id };
    case 'fp':
      return { at, only: DYNAMIC_LEVELS.f, level: DYNAMIC_LEVELS.p, eventId: event.id };
    default:
      return { at, level: DYNAMIC_LEVELS[event.dynamic], eventId: event.id };
  }
};

/** The level in force at `at`, marks at `at` included. */
function levelAt(marks: readonly Mark[], at: Fraction): number {
  let level = DEFAULT_LEVEL;
  for (const mark of marks) {
    if (less(at, mark.at)) break;
    if (mark.level !== undefined) level = mark.level;
  }
  return level;
}

const toNumber = (f: Fraction): number => f[0] / f[1];

/** The next mark up or down the ladder of levels. */
const oneStep = (level: number, rising: boolean): number =>
  (rising ? LADDER.find((l) => l > level) : [...LADDER].reverse().find((l) => l < level)) ?? level;

const sortByAt = <T extends { at: Fraction }>(items: T[]): T[] => items.sort((a, b) => compare(a.at, b.at));

/** The parts that sound: hidden parts are neither drawn nor played. */
export const playedParts = (block: ScoreBlock): Part[] => block.parts.filter((p) => p.visible);

function soundOf(instrument: Instrument, note: MusicEvent['notes'][number]): number | undefined {
  if (instrument.kind === 'percussion') {
    return instrument.percussionMap?.find((entry) => entry.key === note.percussionKey)?.midi;
  }
  if (note.dead) return undefined;
  const midi = pitchToMidi(note.pitch) + instrument.writtenToSounding.semitones;
  return midi >= 0 && midi <= 127 ? midi : undefined;
}

/** A note as it sounds, to tell a changed note from one that stayed. */
const signature = (note: MusicEvent['notes'][number]): string =>
  JSON.stringify([note.pitch, note.string, note.fret, note.percussionKey, note.dead]);

/**
 * PLY-7: the sounds of the notes that a change added, or whose pitch, string or fret it changed. Only when
 * they all belong to one event of one part; dead notes and hidden parts give nothing.
 */
export function writtenSound(
  before: MusicDocument,
  after: MusicDocument,
): { partId: string; instrument: Instrument; keys: number[] } | undefined {
  const known = new Map<string, string>();
  for (const block of before.blocks) {
    if (block.type !== 'score') continue;
    for (const part of block.parts)
      for (const measure of part.measures)
        for (const row of measure.rows)
          for (const voice of row.voices)
            for (const event of voice.events) for (const note of event.notes) known.set(note.id, signature(note));
  }
  const found: { part: Part; event: MusicEvent; notes: MusicEvent['notes'] }[] = [];
  for (const block of after.blocks) {
    if (block.type !== 'score') continue;
    for (const part of block.parts)
      for (const measure of part.measures)
        for (const row of measure.rows)
          for (const voice of row.voices)
            for (const event of voice.events) {
              const changed = event.notes.filter((n) => known.get(n.id) !== signature(n));
              if (changed.length > 0) found.push({ part, event, notes: changed });
            }
  }
  const [only] = found;
  if (found.length !== 1 || !only?.part.visible) return undefined;
  const instrument = instrumentOf(after, only.part);
  if (!instrument) return undefined;
  const keys = only.notes.flatMap((n) => {
    const midi = soundOf(instrument, n);
    return midi === undefined ? [] : [midi];
  });
  return keys.length > 0 ? { partId: only.part.id, instrument, keys } : undefined;
}

/** Every performance of a block, `undefined` if the block is not a score. */
export function perform(doc: MusicDocument, blockId: string): Performance | undefined {
  const block = doc.blocks.find((b) => b.id === blockId);
  if (block?.type !== 'score') return undefined;
  const lengths = measureDurations(block.measures);

  // The measures in the order they are played.
  const measures: PlayedMeasure[] = [];
  let end = ZERO;
  for (const { measureIndex, pass } of playOrder(block.measures)) {
    const length = lengths[measureIndex] ?? ZERO;
    measures.push({ measureIndex, pass, start: end, length });
    end = add(end, length);
  }

  // Tempo: a metronome mark holds until the next one; a text alone changes nothing (NOT-15).
  const tempos: TempoChange[] = [{ at: ZERO, ...DEFAULT_TEMPO }];
  for (const played of measures) {
    const mark = block.measures[played.measureIndex]?.tempo?.metronome;
    if (!mark) continue;
    const last = tempos[tempos.length - 1];
    if (last && equals(last.at, played.start)) tempos.pop();
    tempos.push({ at: played.start, beat: mark.beat, bpm: mark.bpm });
  }

  const parts = playedParts(block);
  const notes: PerformedNote[] = [];
  const holds: Hold[] = [];
  const stepAt = new Map<string, CursorStep>();
  /** Where each event of each part is played, by event id. */
  const occurrences = new Map<string, Fraction[]>();
  const partOfEvent = new Map<string, string>();
  const lengthOf = new Map<string, Fraction>();

  for (const part of parts) {
    const instrument = instrumentOf(doc, part);
    if (!instrument) continue;
    const marks: Mark[] = [];
    const partNotes: { note: PerformedNote; explicit: boolean; event: MusicEvent }[] = [];
    const rows = Math.max(...part.measures.map((m) => m.rows.length), 0);
    const voices = Math.max(...part.measures.flatMap((m) => m.rows.map((r) => r.voices.length)), 0);
    for (let r = 0; r < rows; r++) {
      for (let v = 0; v < voices; v++) {
        /** Notes tied to the next event of the voice, by string and sound. */
        let pending = new Map<string, PerformedNote>();
        for (const played of measures) {
          const voice = part.measures[played.measureIndex]?.rows[r]?.voices[v];
          if (!voice) {
            pending = new Map();
            continue;
          }
          const durations = eventDurations(voice, played.length);
          const onsets = eventOnsets(voice, played.length);
          voice.events.forEach((event, i) => {
            const onset = onsets[i] ?? ZERO;
            const length = durations[i] ?? ZERO;
            const at = add(played.start, onset);
            const next = new Map<string, PerformedNote>();
            if (event.type !== 'space') {
              partOfEvent.set(event.id, part.id);
              lengthOf.set(event.id, length);
              occurrences.set(event.id, [...(occurrences.get(event.id) ?? []), at]);
              // After a D.C. a measure plays again with the same pass: its start in the performance tells them apart.
              const key = `${String(played.start[0])}/${String(played.start[1])}:${String(onset[0])}/${String(onset[1])}`;
              const step = stepAt.get(key) ?? {
                at,
                measureIndex: played.measureIndex,
                pass: played.pass,
                onset,
                eventIds: [],
              };
              step.eventIds.push(event.id);
              stepAt.set(key, step);
              const mark = markOf(event, at);
              if (mark) marks.push(mark);
              if (event.articulations?.includes('fermata'))
                holds.push({ at: add(at, length), extra: mul(length, [1, 2]) });
            }
            if (event.type === 'notes') {
              const graces = (event.grace?.notes ?? []).flatMap((grace) => {
                const midi = soundOf(instrument, { id: '', pitch: grace.pitch });
                return midi === undefined ? [] : [midi];
              });
              const graceLength = min(GRACE_LENGTH, mul(length, fraction(1, 2 * Math.max(graces.length, 1))));
              graces.forEach((midi, g) => {
                const note: PerformedNote = {
                  partId: part.id,
                  eventId: event.id,
                  noteId: undefined,
                  midi,
                  velocity: DEFAULT_LEVEL,
                  start: add(at, mul(graceLength, [g, 1])),
                  length: graceLength,
                };
                notes.push(note);
                partNotes.push({ note, explicit: event.dynamic !== undefined, event });
              });
              const stolen = mul(graceLength, [graces.length, 1]);
              const gate = event.articulations?.includes('staccatissimo')
                ? fraction(1, 4)
                : event.articulations?.includes('staccato')
                  ? fraction(1, 2)
                  : fraction(1, 1);
              for (const written of event.notes) {
                const midi = soundOf(instrument, written);
                if (midi === undefined) continue;
                const tieKey = `${String(written.string ?? 0)}:${String(midi)}`;
                const tied = pending.get(tieKey);
                let note: PerformedNote;
                if (tied) {
                  tied.length = add(tied.length, length);
                  note = tied;
                } else {
                  note = {
                    partId: part.id,
                    eventId: event.id,
                    noteId: written.id,
                    midi,
                    velocity: DEFAULT_LEVEL,
                    start: add(at, stolen),
                    length: mul(sub(length, stolen), written.tieToNext ? fraction(1, 1) : gate),
                    ...(written.bend ? { bend: bendCurve(written.bend) } : {}),
                    ...(written.vibrato ? { vibrato: true } : {}),
                  };
                  notes.push(note);
                  partNotes.push({ note, explicit: event.dynamic !== undefined, event });
                }
                if (written.tieToNext) next.set(tieKey, note);
              }
            }
            pending = next;
          });
        }
      }
    }

    // Hairpins: from the level at their start to the mark at their end, or one step further.
    sortByAt(marks);
    const shaped = new Set<PerformedNote>();
    const hairpins = block.spans
      .filter((s) => (s.kind === 'crescendo' || s.kind === 'diminuendo') && partOfEvent.get(s.fromEventId) === part.id)
      .flatMap((span) =>
        (occurrences.get(span.fromEventId) ?? []).flatMap((from) => {
          const to = (occurrences.get(span.toEventId) ?? []).find((at) => lessOrEqual(from, at));
          return to ? [{ rising: span.kind === 'crescendo', toEventId: span.toEventId, at: from, to }] : [];
        }),
      );
    for (const { rising, toEventId, at: from, to } of sortByAt(hairpins)) {
      const start = levelAt(marks, from);
      const toEnd = add(to, lengthOf.get(toEventId) ?? ZERO);
      const closing = marks.find((m) => m.level !== undefined && lessOrEqual(to, m.at) && lessOrEqual(m.at, toEnd));
      const target = closing?.level ?? oneStep(start, rising);
      if (!closing) {
        marks.push({ at: to, level: target });
        sortByAt(marks);
      }
      const width = toNumber(sub(to, from));
      if (width === 0) continue;
      for (const { note, explicit } of partNotes) {
        if (explicit || !less(from, note.start) || less(to, note.start)) continue;
        note.velocity = Math.round(start + ((target - start) * toNumber(sub(note.start, from))) / width);
        shaped.add(note);
      }
    }

    // Levels of the notes that no hairpin set.
    for (const { note, event } of partNotes) {
      if (shaped.has(note)) continue;
      const own = marks.find((m) => m.eventId === event.id && m.only !== undefined && equals(m.at, note.start));
      note.velocity = own?.only ?? levelAt(marks, note.start);
    }

    // Ottava lines change the sound of what is written under them.
    for (const span of block.spans) {
      if ((span.kind !== 'ottavaUp' && span.kind !== 'ottavaDown') || partOfEvent.get(span.fromEventId) !== part.id)
        continue;
      const shift = span.kind === 'ottavaUp' ? 12 : -12;
      for (const from of occurrences.get(span.fromEventId) ?? []) {
        const to = (occurrences.get(span.toEventId) ?? []).find((at) => lessOrEqual(from, at));
        if (!to) continue;
        for (const { note } of partNotes) {
          if (lessOrEqual(from, note.start) && lessOrEqual(note.start, to)) {
            note.midi = Math.min(127, Math.max(0, note.midi + shift));
          }
        }
      }
    }
  }

  // PLY-6 · techniques of fretted instruments, on the notes already placed.
  for (const span of block.spans) {
    if (span.kind === 'palmMute') {
      const ranges = (occurrences.get(span.fromEventId) ?? []).flatMap((from) => {
        const to = (occurrences.get(span.toEventId) ?? []).find((at) => lessOrEqual(from, at));
        return to ? [{ from, to }] : [];
      });
      for (const note of notes) {
        if (partOfEvent.get(span.fromEventId) !== note.partId) continue;
        if (!ranges.some(({ from, to }) => lessOrEqual(from, note.start) && lessOrEqual(note.start, to))) continue;
        note.length = mul(note.length, PALM_MUTE_GATE);
        note.velocity = Math.max(1, Math.round(note.velocity * PALM_MUTE_VELOCITY));
      }
    }
    if (span.kind === 'slide' && span.fromNoteId && span.toNoteId) {
      // The note glides, in its second half, to the pitch of the next one.
      for (const note of notes) {
        if (note.noteId !== span.fromNoteId) continue;
        const target = notes.find((n) => n.noteId === span.toNoteId && less(note.start, n.start));
        if (!target || target.midi === note.midi) continue;
        note.bend = [
          { at: [1, 2], semitones: 0 },
          { at: [1, 1], semitones: target.midi - note.midi },
        ];
      }
    }
  }

  // The metronome counts the beats of each played measure; a pickup counts the last beats of its meter.
  const clicks: Click[] = [];
  for (const played of measures) {
    const meter = meterAt(block, played.measureIndex);
    const full = meterLength(meter);
    const offset = played.measureIndex === 0 && less(played.length, full) ? sub(full, played.length) : ZERO;
    const beat = beatLength(meter);
    for (let p = ZERO; less(sub(p, offset), played.length) || less(p, offset); p = add(p, beat)) {
      if (less(p, offset)) continue;
      clicks.push({ at: add(played.start, sub(p, offset)), accent: equals(p, ZERO) });
    }
  }

  const warp = warping(holds);
  const steps = sortByAt([...stepAt.values()]);
  return {
    blockId,
    measures: measures.map((m) => {
      const start = warp.onset(m.start);
      return { ...m, start, length: sub(warp.end(add(m.start, m.length)), start) };
    }),
    notes: notes
      .map((n) => {
        const start = warp.onset(n.start);
        return { ...n, start, length: sub(warp.end(add(n.start, n.length)), start) };
      })
      .sort((a, b) => compare(a.start, b.start) || a.midi - b.midi),
    tempos: tempos.map((t) => ({ ...t, at: warp.onset(t.at) })),
    steps: steps.map((s) => ({ ...s, at: warp.onset(s.at) })),
    clicks: clicks.map((c) => ({ ...c, at: warp.onset(c.at) })),
    end: warp.end(end),
  };
}

/**
 * Fermatas stretch the time after them. A sound that starts at or after a hold moves by it; a sound that
 * ends at or after it lasts longer, so the held note and everything sounding with it wait together.
 */
function warping(holds: readonly Hold[]): { onset: (at: Fraction) => Fraction; end: (at: Fraction) => Fraction } {
  const longest = new Map<string, Hold>();
  for (const hold of holds) {
    const key = `${String(hold.at[0])}/${String(hold.at[1])}`;
    const known = longest.get(key);
    if (!known || less(known.extra, hold.extra)) longest.set(key, hold);
  }
  const sorted = sortByAt([...longest.values()]);
  const shift = (at: Fraction): Fraction =>
    sorted.reduce((total, hold) => (lessOrEqual(hold.at, at) ? add(total, hold.extra) : total), ZERO);
  return { onset: (at) => add(at, shift(at)), end: (at) => add(at, shift(at)) };
}

/** The first moment, in playing order, of the measure and onset given, or of the first step after them. */
export function positionOf(performance: Performance, measureIndex: number, onset: Fraction): Fraction | undefined {
  const step = performance.steps.find((s) => s.measureIndex === measureIndex && lessOrEqual(onset, s.onset));
  return step?.at ?? performance.steps.find((s) => s.measureIndex > measureIndex)?.at;
}

/**
 * The performance from `from` on, moved so that `from` is 0 (PLY-1, from the selection). A sound that began
 * before `from` is left out; the tempo in force at `from` becomes the first one.
 */
export function startingAt(performance: Performance, from: Fraction): Performance {
  if (equals(from, ZERO)) return performance;
  const keep = <T extends { at: Fraction }>(items: readonly T[]): T[] =>
    items.filter((i) => lessOrEqual(from, i.at)).map((i) => ({ ...i, at: sub(i.at, from) }));
  const tempoBefore = [...performance.tempos].reverse().find((t) => lessOrEqual(t.at, from)) ?? performance.tempos[0];
  const later = keep(performance.tempos).filter((t) => !equals(t.at, ZERO));
  return {
    ...performance,
    measures: performance.measures
      .filter((m) => less(from, add(m.start, m.length)))
      .map((m) => {
        const start = less(m.start, from) ? from : m.start;
        return { ...m, start: sub(start, from), length: sub(add(m.start, m.length), start) };
      }),
    notes: performance.notes
      .filter((n) => lessOrEqual(from, n.start))
      .map((n) => ({ ...n, start: sub(n.start, from) })),
    tempos: [{ ...(tempoBefore ?? { beat: DEFAULT_TEMPO.beat, bpm: DEFAULT_TEMPO.bpm }), at: ZERO }, ...later],
    steps: keep(performance.steps),
    clicks: keep(performance.clicks),
    end: sub(performance.end, from),
  };
}

/** The bar of clicks before the music (PLY-5): one measure of the meter where playing starts. */
export function countIn(
  doc: MusicDocument,
  blockId: string,
  measureIndex: number,
): { length: Fraction; clicks: Click[] } {
  const block = doc.blocks.find((b) => b.id === blockId);
  if (block?.type !== 'score') return { length: ZERO, clicks: [] };
  const meter = meterAt(block, measureIndex);
  const length = meterLength(meter);
  const beat = beatLength(meter);
  const clicks: Click[] = [];
  for (let p = ZERO; less(p, length); p = add(p, beat)) clicks.push({ at: p, accent: equals(p, ZERO) });
  return { length, clicks };
}
