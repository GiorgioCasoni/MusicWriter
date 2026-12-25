/**
 * The content of one bar of one staff: voices, events, notes and techniques (GPI-2). Whatever the
 * document cannot hold goes to the report (GPI-3).
 */
import { model } from '@coderline/alphatab/core';
import { DRUM_MAP } from '../../core/instruments/catalog';
import { eventDurations } from '../../core/model/invariants';
import type {
  Duration,
  Fraction,
  GraceNote,
  MusicEvent,
  Note,
  Pitch,
  RowMeasure,
  Span,
  Tuplet,
  Voice,
} from '../../core/model/schema';
import { add, compare, type Meter, restDurations, sum, ZERO } from '../../core/model/time';
import { maxFret } from '../../core/theory/fretboard';
import { spellMidi } from '../../core/theory/spelling';
import type { ImportIssueCode } from '../issues';
import type { Shapes } from './chords';
import type { Ids, IssueLog } from './collect';
import type { PartPlan } from './instruments';

/** A span waiting for the end of the conversion, when every event is known. */
export interface PendingSpan {
  kind: Span['kind'];
  from: string;
  to: string;
  fromNote?: string;
  toNote?: string;
  measure: number;
}

interface Run {
  from: string;
  to: string;
  count: number;
  measure: number;
}

type RunKind = 'palmMute' | 'letRing' | 'crescendo' | 'diminuendo';
const RUN_KINDS: readonly RunKind[] = ['palmMute', 'letRing', 'crescendo', 'diminuendo'];

/** What the conversion of one part carries from a measure to the next. */
export class PartState {
  /** The dynamic in force in each voice: Guitar Pro starts every track at forte. */
  readonly dynamics = new Map<string, model.DynamicValue>();
  readonly pending: PendingSpan[] = [];
  readonly notes = new Map<model.Note, { noteId: string; eventId: string; note: Note }>();
  private readonly runs = new Map<string, Run & { kind: RunKind }>();

  constructor(
    readonly plan: PartPlan,
    private readonly log: IssueLog,
  ) {}

  issue(code: ImportIssueCode, measure: number): void {
    this.log.add(code, this.plan.label, measure);
  }

  /** Palm mute, let ring and hairpins: consecutive events of one voice with the flag form one span. */
  runStep(voiceKey: string, flags: ReadonlySet<RunKind>, eventId: string, measure: number): void {
    for (const kind of RUN_KINDS) {
      const key = `${voiceKey}/${kind}`;
      const run = this.runs.get(key);
      if (flags.has(kind)) {
        if (run) {
          run.to = eventId;
          run.count += 1;
        } else this.runs.set(key, { kind, from: eventId, to: eventId, count: 1, measure });
      } else if (run) {
        this.closeRun(key, run, eventId);
      }
    }
  }

  /** At the end of the part, the runs still open close on their last event. */
  closeRuns(): void {
    for (const [key, run] of this.runs) this.closeRun(key, run, undefined);
  }

  private closeRun(key: string, run: Run & { kind: RunKind }, next: string | undefined): void {
    this.runs.delete(key);
    if (run.kind === 'crescendo' || run.kind === 'diminuendo') {
      // A hairpin on one beat goes on to the next event, where Guitar Pro ends it.
      if (run.count === 1) {
        if (!next) {
          this.issue('spanBroken', run.measure);
          return;
        }
        run.to = next;
      }
    }
    this.pending.push({ kind: run.kind, from: run.from, to: run.to, measure: run.measure });
  }
}

export interface BarContext {
  ids: Ids;
  shapes: Shapes;
  state: PartState;
  measure: number;
  row: number;
  length: Fraction;
  meter: Meter;
  /** The key as written for the instrument, for the names of pitches that come from frets. */
  writtenFifths: number;
}

const BASES = [1, 2, 4, 8, 16, 32, 64] as const;

function durationOf(beat: model.Beat, report: (code: ImportIssueCode) => void): Duration {
  const value = Math.round(beat.duration);
  let base = BASES.find((b) => b === value);
  if (!base) {
    report('duration');
    base = value < 1 ? 1 : 64;
  }
  let dots = Math.max(0, Math.round(beat.dots));
  if (dots > 2) {
    report('duration');
    dots = 2;
  }
  return { base, dots };
}

const DYNAMICS = new Map<model.DynamicValue, NonNullable<MusicEvent['dynamic']>>([
  [model.DynamicValue.PPP, 'ppp'],
  [model.DynamicValue.PP, 'pp'],
  [model.DynamicValue.P, 'p'],
  [model.DynamicValue.MP, 'mp'],
  [model.DynamicValue.MF, 'mf'],
  [model.DynamicValue.F, 'f'],
  [model.DynamicValue.FF, 'ff'],
  [model.DynamicValue.FFF, 'fff'],
  [model.DynamicValue.SFZ, 'sfz'],
  [model.DynamicValue.FP, 'fp'],
]);

/** Dynamics the document lacks, written with the nearest one; reported. */
const NEAREST_DYNAMIC = new Map<model.DynamicValue, NonNullable<MusicEvent['dynamic']>>([
  [model.DynamicValue.PPPP, 'ppp'],
  [model.DynamicValue.PPPPP, 'ppp'],
  [model.DynamicValue.PPPPPP, 'ppp'],
  [model.DynamicValue.FFFF, 'fff'],
  [model.DynamicValue.FFFFF, 'fff'],
  [model.DynamicValue.FFFFFF, 'fff'],
  [model.DynamicValue.SF, 'sfz'],
  [model.DynamicValue.SFFZ, 'sfz'],
  [model.DynamicValue.FZ, 'sfz'],
  [model.DynamicValue.RF, 'sfz'],
  [model.DynamicValue.RFZ, 'sfz'],
  [model.DynamicValue.SFP, 'fp'],
  [model.DynamicValue.SFPP, 'fp'],
]);

/**
 * Second sounds of the same drum, written in the same place on the staff: the document's drum map has
 * one sound per place, so they take it without a report.
 */
const DRUM_SAME = new Map<number, number>([
  [35, 36], // acoustic bass drum → kick
  [40, 38], // electric snare → snare
  [57, 49], // crash 2 → crash
  [59, 51], // ride 2 → ride
]);

/** Drum sounds the drum map lacks, written with the nearest sound of the same family; reported. */
const DRUM_FAMILY = new Map<number, number>([
  [37, 38], // side stick → snare
  [39, 38], // hand clap → snare
  [41, 43], // low floor tom → floor tom
  [44, 42], // pedal hi-hat → hi-hat
  [45, 47], // low tom → mid tom
  [48, 50], // high-mid tom → high tom
  [52, 49], // chinese cymbal → crash
  [55, 49], // splash → crash
  [53, 51], // ride bell → ride
]);

const drumKeyOf = (midi: number): string | undefined => DRUM_MAP.find((e) => e.midi === midi)?.key;

/** The MIDI sound of a drum note: alphaTab keeps it in the track's articulations. */
function drumMidi(note: model.Note): number | undefined {
  const track = note.beat.voice.bar.staff.track as unknown as {
    percussionArticulations?: { outputMidiNumber: number }[];
  };
  return track.percussionArticulations?.[note.percussionArticulation]?.outputMidiNumber;
}

interface NoteResult {
  pitch: Pitch;
  string?: number;
  fret?: number;
  percussionKey?: string;
}

/** Pitch, string and fret of a note, or undefined if the document cannot hold it (reported). */
function placeNote(ctx: BarContext, note: model.Note, report: (code: ImportIssueCode) => void): NoteResult | undefined {
  const { instrument } = ctx.state.plan;
  if (instrument.kind === 'percussion') {
    const midi = drumMidi(note);
    let key = midi === undefined ? undefined : drumKeyOf(DRUM_SAME.get(midi) ?? midi);
    if (!key && midi !== undefined) {
      const near = DRUM_FAMILY.get(midi);
      key = near === undefined ? undefined : drumKeyOf(near);
      report('drumSound');
    } else if (!key) report('drumSound');
    const entry = DRUM_MAP.find((e) => e.key === key);
    return entry ? { pitch: { ...entry.position }, percussionKey: entry.key } : undefined;
  }
  const semitones = instrument.writtenToSounding.semitones;
  const fretted = instrument.fretted;
  if (fretted) {
    // alphaTab numbers strings from the lowest; the document from the highest (data model § 4.1).
    const string = fretted.tuning.length + 1 - Math.round(note.string);
    const fret = Math.round(note.fret);
    const open = fretted.tuning[string - 1];
    if (open === undefined || fret < 0 || fret > maxFret(fretted)) {
      report('fretRange');
      return undefined;
    }
    const written = open + fretted.capo + fret - semitones;
    if (written < 0 || written > 127) {
      report('fretRange');
      return undefined;
    }
    return { pitch: spellMidi(written, ctx.writtenFifths), string, fret };
  }
  const written = Math.round(note.calculateRealValue(true, false)) - semitones;
  if (!Number.isFinite(written) || written < 0 || written > 127) {
    report('fretRange');
    return undefined;
  }
  return { pitch: spellMidi(written, ctx.writtenFifths) };
}

/** Grace notes of the beats that precede a beat (GPI-2 does not list them; they are kept). */
function graceNotes(ctx: BarContext, beat: model.Beat, report: (code: ImportIssueCode) => void): GraceNote[] {
  const notes: GraceNote[] = [];
  const strings = new Set<number>();
  for (const n of beat.notes) {
    const placed = placeNote(ctx, n, report);
    if (!placed || placed.percussionKey) continue;
    if (placed.string !== undefined) {
      if (strings.has(placed.string)) continue;
      strings.add(placed.string);
    }
    const grace: GraceNote = { pitch: placed.pitch };
    if (placed.string !== undefined) grace.string = placed.string;
    if (placed.fret !== undefined) grace.fret = placed.fret;
    notes.push(grace);
  }
  return notes;
}

function bendOf(note: model.Note, report: (code: ImportIssueCode) => void): Note['bend'] {
  if (!note.hasBend || !note.bendPoints || note.bendPoints.length === 0) return undefined;
  const values = note.bendPoints.map((p) => p.value);
  const top = Math.round(Math.max(...values));
  if (top < 1) return undefined;
  if (top > 12) report('bendShape');
  const quarterTones = Math.min(12, top);
  switch (note.bendType) {
    case model.BendType.Bend:
      return { kind: 'bend', quarterTones };
    case model.BendType.BendRelease:
      return { kind: 'bendRelease', quarterTones };
    case model.BendType.Prebend:
      return { kind: 'preBend', quarterTones };
    case model.BendType.Hold:
    case model.BendType.Release:
      // The rest of a bend tied from the note before: that note carries it.
      report('bendShape');
      return undefined;
    default: {
      report('bendShape');
      const first = values[0] ?? 0;
      const last = values[values.length - 1] ?? 0;
      if (first > 0) return { kind: 'preBend', quarterTones };
      return { kind: last < top ? 'bendRelease' : 'bend', quarterTones };
    }
  }
}

/** Builds one event from a beat; notes are registered for ties and spans. */
function convertBeat(ctx: BarContext, beat: model.Beat, voice: number, runFlags: Set<RunKind>): MusicEvent {
  const { state, ids, measure } = ctx;
  const report = (code: ImportIssueCode): void => {
    state.issue(code, measure);
  };
  const event: MusicEvent = { id: ids.next('e'), type: 'rest', duration: durationOf(beat, report), notes: [] };
  if (beat.isEmpty) {
    if (voice > 0) event.type = 'space';
    return event;
  }

  const articulations = new Set<NonNullable<MusicEvent['articulations']>[number]>();
  if (beat.fermata) articulations.add('fermata');
  if (!beat.isRest) convertNotes(ctx, beat, event, articulations, runFlags, report);
  if (event.notes.length > 0) {
    event.type = 'notes';
    beatTechniques(ctx, beat, event, articulations, runFlags, report);
  } else if (beat.lyrics?.some((l) => l.trim() !== '')) report('lyricsOnRest');
  if (articulations.size > 0) event.articulations = [...articulations];
  return event;
}

function convertNotes(
  ctx: BarContext,
  beat: model.Beat,
  event: MusicEvent,
  articulations: Set<NonNullable<MusicEvent['articulations']>[number]>,
  runFlags: Set<RunKind>,
  report: (code: ImportIssueCode) => void,
): void {
  const { state, ids, measure } = ctx;
  const strings = new Set<number>();
  const drums = new Set<string>();
  let accent = model.AccentuationType.None;
  for (const n of beat.notes) {
    const placed = placeNote(ctx, n, report);
    if (!placed) continue;
    if (placed.string !== undefined) {
      if (strings.has(placed.string)) {
        report('stringConflict');
        continue;
      }
      strings.add(placed.string);
    }
    if (placed.percussionKey !== undefined) {
      if (drums.has(placed.percussionKey)) continue;
      drums.add(placed.percussionKey);
    }
    const note: Note = { id: ids.next('n'), pitch: placed.pitch };
    if (placed.string !== undefined) note.string = placed.string;
    if (placed.fret !== undefined) note.fret = placed.fret;
    if (placed.percussionKey !== undefined) note.percussionKey = placed.percussionKey;
    event.notes.push(note);
    state.notes.set(n, { noteId: note.id, eventId: event.id, note });

    // Ties and the spans that end on this note: their first note was converted before.
    const linked = (origin: model.Note | null, kind: PendingSpan['kind'], withNotes: boolean): void => {
      if (!origin) return;
      const from = state.notes.get(origin);
      if (!from) {
        report('spanBroken');
        return;
      }
      const span: PendingSpan = { kind, from: from.eventId, to: event.id, measure };
      if (withNotes) {
        span.fromNote = from.noteId;
        span.toNote = note.id;
      }
      state.pending.push(span);
    };
    if (n.isTieDestination && n.tieOrigin) {
      const origin = state.notes.get(n.tieOrigin);
      if (origin) origin.note.tieToNext = true;
      else report('tie');
    }
    if (n.isHammerPullDestination) linked(n.hammerPullOrigin, 'hammerPull', true);
    if (n.slideOrigin && state.plan.instrument.fretted) linked(n.slideOrigin, 'slide', true);
    if (n.isSlurDestination) linked(n.slurOrigin, 'slur', false);

    if (n.isDead) note.dead = true;
    if (n.isGhost) note.ghost = true;
    if (n.harmonicType === model.HarmonicType.Natural) note.harmonic = 'natural';
    else if (n.harmonicType !== model.HarmonicType.None) {
      note.harmonic = 'artificial';
      if (n.harmonicType !== model.HarmonicType.Artificial) report('harmonicKind');
    }
    if (n.vibrato !== model.VibratoType.None || beat.vibrato !== model.VibratoType.None) note.vibrato = true;
    const bend = bendOf(n, report);
    if (bend) note.bend = bend;
    if (n.slideInType !== model.SlideInType.None) report('slideInOut');
    const slideOut = n.slideOutType;
    if (slideOut !== model.SlideOutType.None) {
      const toTarget = slideOut === model.SlideOutType.Shift || slideOut === model.SlideOutType.Legato;
      if (!toTarget || !n.slideTarget) report('slideInOut');
    }
    if (n.isPalmMute) runFlags.add('palmMute');
    if (n.isLetRing) runFlags.add('letRing');
    if (n.isLeftHandTapped) report('tapping');
    if (n.isFingering) report('fingering');
    if (n.isStaccato) articulations.add('staccato');
    if (n.accentuated > accent) accent = n.accentuated;
    if (n.isTrill) {
      report('trill');
      event.ornament ??= 'trill';
    }
    if (n.ornament !== model.NoteOrnament.None) {
      if (n.ornament === model.NoteOrnament.Turn) event.ornament ??= 'turn';
      else if (n.ornament === model.NoteOrnament.LowerMordent) event.ornament ??= 'mordent';
      else {
        report('ornament');
        event.ornament ??= n.ornament === model.NoteOrnament.InvertedTurn ? 'turn' : 'mordent';
      }
    }
  }
  if (accent === model.AccentuationType.Normal) articulations.add('accent');
  if (accent === model.AccentuationType.Heavy) articulations.add('marcato');
  if (accent === model.AccentuationType.Tenuto) articulations.add('tenuto');
}

function beatTechniques(
  ctx: BarContext,
  beat: model.Beat,
  event: MusicEvent,
  articulations: Set<NonNullable<MusicEvent['articulations']>[number]>,
  runFlags: Set<RunKind>,
  report: (code: ImportIssueCode) => void,
): void {
  const { state, shapes } = ctx;
  if (beat.isPalmMute) runFlags.add('palmMute');
  if (beat.isLetRing) runFlags.add('letRing');
  if (beat.crescendo === model.CrescendoType.Crescendo) runFlags.add('crescendo');
  if (beat.crescendo === model.CrescendoType.Decrescendo) runFlags.add('diminuendo');
  if (beat.pickStroke === model.PickStroke.Down) articulations.add('downBow');
  if (beat.pickStroke === model.PickStroke.Up) articulations.add('upBow');
  if (beat.brushType === model.BrushType.BrushDown) event.strum = 'down';
  else if (beat.brushType === model.BrushType.BrushUp) event.strum = 'up';
  else if (beat.brushType !== model.BrushType.None) event.strum = 'arpeggio';
  // Tremolo picking: one, two or three slashes through the stem, as in the document.
  const marks = beat.tremoloPicking?.marks ?? 0;
  if (marks > 0) {
    if (marks > 3 || event.ornament) report('ornament');
    if (!event.ornament) event.ornament = marks === 1 ? 'tremolo1' : marks === 2 ? 'tremolo2' : 'tremolo3';
  }
  if (beat.hasWhammyBar) report('whammy');
  if (beat.tap) report('tapping');
  if (beat.slap || beat.pop || beat.deadSlapped) report('slapPop');
  if (beat.fade !== model.FadeType.None) report('fade');
  if (beat.wahPedal !== model.WahPedal.None) report('wah');
  if (beat.rasgueado !== model.Rasgueado.None) report('rasgueado');
  if (beat.golpe !== model.GolpeType.None) report('golpe');
  if (beat.barreFret > 0) report('barre');
  if (beat.ottava !== model.Ottavia.Regular) report('ottava');

  // Dynamics are written where they change, from the forte every Guitar Pro track starts with.
  const voiceKey = `${String(ctx.row)}/${String(beat.voice.index)}`;
  if (beat.dynamics !== (state.dynamics.get(voiceKey) ?? model.DynamicValue.F)) {
    const exact = DYNAMICS.get(beat.dynamics);
    const near = NEAREST_DYNAMIC.get(beat.dynamics);
    if (exact) event.dynamic = exact;
    else if (near) {
      event.dynamic = near;
      report('dynamic');
    } else report('dynamic');
    state.dynamics.set(voiceKey, beat.dynamics);
  }

  const text = beat.text?.trim();
  if (text) event.text = { value: text, placement: 'above' };

  const chord = beat.chord;
  if (chord) {
    const symbol = chord.name.trim();
    const fretted = state.plan.instrument.fretted;
    if (!symbol) report('chordName');
    else {
      const shape = fretted ? shapes.fretted(chord, symbol, fretted.tuning) : { broken: chord.strings.length > 0 };
      if (shape.broken) report('chordDiagram');
      event.chord = { symbol, showDiagram: chord.showDiagram && shape.id !== undefined };
      if (shape.id !== undefined) event.chord.shapeId = shape.id;
    }
  }

  const lyrics: NonNullable<MusicEvent['lyrics']> = [];
  (beat.lyrics ?? []).forEach((line, i) => {
    let text = line.trim();
    if (!text) return;
    let continues: 'none' | 'hyphen' | 'extender' = 'none';
    if (text.endsWith('-')) {
      continues = 'hyphen';
      text = text.replace(/-+$/, '');
    } else if (text.endsWith('_')) {
      continues = 'extender';
      text = text.replace(/_+$/, '');
    }
    lyrics.push({ verse: i + 1, text, continues });
  });
  if (lyrics.length > 0) event.lyrics = lyrics;
}

/** Fills a voice up to the length of the measure, or cuts what goes past it (reported). */
function fitVoice(ctx: BarContext, voice: Voice, index: number, hadNotes: boolean): Voice | undefined {
  const { length, meter, ids, state, measure } = ctx;
  const events = voice.events;
  const tuplets = voice.tuplets;
  const total = (): Fraction => sum(eventDurations({ events, tuplets }));
  const pop = (): void => {
    const removed = events.pop();
    if (!removed) return;
    for (const t of [...tuplets]) {
      const first = events.findIndex((e) => e.id === t.firstEventId);
      if (first < 0) tuplets.splice(tuplets.indexOf(t), 1);
      else t.eventCount = Math.min(t.eventCount, events.length - first);
    }
  };
  let cut = false;
  while (events.length > 0 && compare(total(), length) > 0) {
    if (events[events.length - 1]?.type === 'notes') cut = true;
    pop();
  }
  if (cut) state.issue('measureLong', measure);
  // Rests (spaces in voices 2–4) for what is left; a start that no rest can reach loses its last event.
  let filler: Duration[] | undefined;
  let padded = false;
  while (!(filler = restDurations(total(), length, meter))) {
    if (events.length === 0) break;
    if (events[events.length - 1]?.type === 'notes') state.issue('measureLong', measure);
    pop();
  }
  if (events.length === 0 && index > 0) return undefined;
  if (events.every((e) => e.type !== 'notes') && index === 0) {
    // A voice 1 without notes: one whole-measure rest, as in a new measure (data model § 4.4, rule 7).
    return {
      events: [{ id: ids.next('e'), type: 'rest', duration: { base: 1, dots: 0 }, notes: [], fullMeasureRest: true }],
      tuplets: [],
    };
  }
  for (const duration of filler ?? []) {
    padded = true;
    events.push({ id: ids.next('e'), type: index === 0 ? 'rest' : 'space', duration, notes: [] });
  }
  if (padded && index === 0 && hadNotes) state.issue('measureShort', measure);
  return { events, tuplets };
}

/** One bar of one staff to the row measure of the document. */
export function convertBar(ctx: BarContext, bar: model.Bar | undefined): RowMeasure {
  const { state, ids, measure, row } = ctx;
  const voices: Voice[] = [];
  const sources = bar?.voices ?? [];
  let last = 0;
  sources.forEach((v, i) => {
    if (v.isEmpty) return;
    if (i >= 4) state.issue('voices', measure);
    else last = Math.max(last, i);
  });
  for (let vi = 0; vi <= last; vi++) {
    const source = sources[vi];
    const events: MusicEvent[] = [];
    const tuplets: Tuplet[] = [];
    let grace: MusicEvent['grace'];
    let open: { group: model.TupletGroup | null; tuplet: Tuplet; key: string } | undefined;
    let hadNotes = false;
    for (const beat of source?.beats ?? []) {
      if (beat.graceType !== model.GraceType.None) {
        if (beat.graceType === model.GraceType.BendGrace) {
          state.issue('grace', measure);
          continue;
        }
        const notes = graceNotes(ctx, beat, (code) => {
          state.issue(code, measure);
        });
        if (notes.length > 0) {
          grace ??= { slash: beat.graceType === model.GraceType.BeforeBeat, notes: [] };
          grace.notes.push(...notes);
        }
        continue;
      }
      const flags = new Set<RunKind>();
      const event = convertBeat(ctx, beat, vi, flags);
      if (grace) {
        if (event.type === 'notes') event.grace = grace;
        else state.issue('grace', measure);
        grace = undefined;
      }
      if (event.type === 'notes') hadNotes = true;
      state.runStep(`${String(row)}/${String(vi)}`, flags, event.id, measure);

      const numerator = Math.round(beat.tupletNumerator);
      const denominator = Math.round(beat.tupletDenominator);
      if (beat.hasTuplet && numerator >= 2 && denominator >= 1 && numerator !== denominator) {
        const key = `${String(numerator)}:${String(denominator)}`;
        if (open && open.key === key && open.group === beat.tupletGroup && open.group !== null)
          open.tuplet.eventCount += 1;
        else {
          const tuplet: Tuplet = {
            id: ids.next('t'),
            firstEventId: event.id,
            eventCount: 1,
            actual: numerator,
            normal: denominator,
          };
          tuplets.push(tuplet);
          open = { group: beat.tupletGroup, tuplet, key };
        }
      } else open = undefined;
      events.push(event);
    }
    if (grace) state.issue('grace', measure);
    const fitted = fitVoice(ctx, { events, tuplets }, vi, hadNotes);
    if (fitted) voices.push(fitted);
  }
  if (voices.length === 0) {
    voices.push({
      events: [{ id: ids.next('e'), type: 'rest', duration: { base: 1, dots: 0 }, notes: [], fullMeasureRest: true }],
      tuplets: [],
    });
  }

  const rowMeasure: RowMeasure = { voices, clefChanges: [] };
  return rowMeasure;
}

/** Start of a measure's events, for the order of spans. */
export const onsetsOf = (voice: Voice, length: Fraction): Fraction[] => {
  let position: Fraction = ZERO;
  return eventDurations(voice, length).map((d) => {
    const onset = position;
    position = add(position, d);
    return onset;
  });
};
