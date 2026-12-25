/**
 * Fretted instruments (TAB-6, TAB-7, TAB-8, TAB-10): tunings and capo, the string of a note, and the
 * guitar techniques. String and fret always agree with the pitch (data model § 4.1).
 */
import { nextEventInVoice, tieTarget } from '../model/invariants';
import { pitchToMidi, soundingMidi } from '../model/pitch';
import { keyAt } from '../model/query';
import {
  FrettedSetupSchema,
  type Instrument,
  type MusicDocument,
  type MusicEvent,
  type Note,
  type Pitch,
  type ScoreBlock,
  type Span,
} from '../model/schema';
import { fretFor, maxFret, pitchOfFret } from '../theory/fretboard';
import { writtenKeyFifths } from '../theory/spelling';
import { MAX_STRINGS, MIN_STRINGS } from '../theory/tunings';
import { voiceEvents } from '../input/selection';
import { removeNote } from './notes';
import { eventAt, noteAt, score } from './resolve';
import { type Command, refuse } from './run';
import { addSpan } from './structure';

type Fretted = NonNullable<Instrument['fretted']>;

/** A note and where it is, enough to change it and to report it. */
export interface PlacedNote {
  block: ScoreBlock;
  partId: string;
  measureIndex: number;
  event: MusicEvent;
  note: Note;
}

/** Notes joined by ties, in time order: they share pitch and string and must move together (rule 6). */
type Chain = PlacedNote[];

/** Every tie chain of every part that plays the instrument, in document order. */
function chainsOf(doc: MusicDocument, instrumentId: string): Chain[] {
  const chains: Chain[] = [];
  for (const block of doc.blocks) {
    if (block.type !== 'score') continue;
    for (const part of block.parts) {
      if (part.instrumentId !== instrumentId) continue;
      part.rows.forEach((_, rowIndex) => {
        const voices = Math.max(...part.measures.map((m) => m.rows[rowIndex]?.voices.length ?? 0));
        for (let voiceIndex = 0; voiceIndex < voices; voiceIndex++) {
          const events = voiceEvents(part, rowIndex, voiceIndex);
          const seen = new Set<Note>();
          events.forEach(({ event }, i) => {
            for (const note of event.notes) {
              if (seen.has(note)) continue;
              const chain: Chain = [];
              let current: Note | undefined = note;
              let k = i;
              while (current && k < events.length) {
                const at = events[k];
                if (!at) break;
                seen.add(current);
                chain.push({ block, partId: part.id, measureIndex: at.measureIndex, event: at.event, note: current });
                if (!current.tieToNext) break;
                current = tieTarget(current, events[k + 1]?.event);
                k += 1;
              }
              if (chain.length > 0) chains.push(chain);
            }
          });
        }
      });
    }
  }
  return chains;
}

/** The tie chain a note belongs to. */
function chainOf(doc: MusicDocument, noteId: string, instrumentId: string): Chain {
  return chainsOf(doc, instrumentId).find((c) => c.some((p) => p.note.id === noteId)) ?? refuse('notFound');
}

const fifthsAt = (block: ScoreBlock, measureIndex: number, instrument: Instrument): number =>
  writtenKeyFifths(keyAt(block, measureIndex).fifths, instrument);

/** Strings taken in an event by notes outside the chain. */
const takenBy = (event: MusicEvent, chain: Chain): Set<number> =>
  new Set(
    event.notes.filter((n) => !chain.some((p) => p.note === n) && n.string !== undefined).map((n) => n.string ?? 0),
  );

// ---------------------------------------------------------------- tuning and capo (TAB-6, TAB-7)

export type RetuneMode = 'keepFrets' | 'keepSounds';

export interface FrettedChange {
  tuning: number[];
  capo: number;
}

/** A note that the new tuning cannot play: it is listed before anything happens (TAB-7). */
export interface UnplayableNote {
  blockId: string;
  partId: string;
  measureIndex: number;
  eventId: string;
  noteId: string;
  string: number;
  fret: number;
  pitch: Pitch;
}

export interface RetunePlan {
  /** New string, fret and written pitch of every note that stays. */
  moves: Map<string, { string: number; fret: number; pitch: Pitch }>;
  unplayable: UnplayableNote[];
  /** Hammer-ons and slides whose two notes end up on different strings, and so are lost. */
  lostSpans: { blockId: string; spanId: string; kind: Span['kind'] }[];
}

function validChange(fretted: Fretted, change: FrettedChange): Fretted {
  const next = { ...fretted, tuning: [...change.tuning], capo: change.capo };
  if (!FrettedSetupSchema.safeParse(next).success) refuse('invalidArguments');
  if (next.tuning.length < MIN_STRINGS || next.tuning.length > MAX_STRINGS) refuse('invalidArguments');
  if (next.capo >= next.frets) refuse('invalidArguments');
  return next;
}

/**
 * What a new tuning or capo does to the notes (TAB-7), without changing anything.
 * - keepFrets: every note keeps string and fret, and its sound follows. Notes on strings that are gone,
 *   or past the last fret, cannot be played.
 * - keepSounds: every note keeps its sound. It stays on its string when it can; otherwise it moves to the
 *   free string of § 4.5 (lowest fret, then highest string). A note with no such string cannot be played.
 * Tied notes move together.
 */
export function planRetune(
  doc: MusicDocument,
  instrumentId: string,
  change: FrettedChange,
  mode: RetuneMode,
): RetunePlan {
  const instrument = doc.instruments.find((i) => i.id === instrumentId) ?? refuse('notFound');
  const old = instrument.fretted ?? refuse('notFretted');
  const fretted = validChange(old, change);
  const retuned: Instrument = { ...instrument, fretted };
  const plan: RetunePlan = { moves: new Map(), unplayable: [], lostSpans: [] };
  const chains = chainsOf(doc, instrumentId);
  const lost = (chain: Chain): void => {
    for (const p of chain) {
      plan.unplayable.push({
        blockId: p.block.id,
        partId: p.partId,
        measureIndex: p.measureIndex,
        eventId: p.event.id,
        noteId: p.note.id,
        string: p.note.string ?? 0,
        fret: p.note.fret ?? 0,
        pitch: { ...p.note.pitch },
      });
    }
  };
  // Strings already given, per event, in the new layout.
  const taken = new Map<MusicEvent, Set<number>>();
  const take = (chain: Chain, string: number, fret: number, pitch: Pitch): void => {
    for (const p of chain) {
      plan.moves.set(p.note.id, { string, fret, pitch: { ...pitch } });
      const set = taken.get(p.event) ?? new Set<number>();
      set.add(string);
      taken.set(p.event, set);
    }
  };
  const free = (chain: Chain, string: number): boolean => chain.every((p) => !taken.get(p.event)?.has(string));

  if (mode === 'keepFrets') {
    for (const chain of chains) {
      const first = chain[0];
      const string = first?.note.string;
      const fret = first?.note.fret;
      if (!first || string === undefined || fret === undefined) continue;
      const pitch =
        string <= fretted.tuning.length && fret <= maxFret(fretted)
          ? pitchOfFret(retuned, string, fret, fifthsAt(first.block, first.measureIndex, retuned))
          : undefined;
      if (pitch) take(chain, string, fret, pitch);
      else lost(chain);
    }
  } else {
    const waiting: Chain[] = [];
    for (const chain of chains) {
      const first = chain[0];
      const string = first?.note.string;
      if (!first || string === undefined) continue;
      const fret = fretFor(fretted, string, soundingMidi(first.note.pitch, instrument));
      if (fret !== undefined) take(chain, string, fret, first.note.pitch);
      else waiting.push(chain);
    }
    for (const chain of waiting) {
      const first = chain[0];
      if (!first) continue;
      const sounding = soundingMidi(first.note.pitch, instrument);
      let best: { string: number; fret: number } | undefined;
      for (let string = 1; string <= fretted.tuning.length; string++) {
        const fret = fretFor(fretted, string, sounding);
        if (fret === undefined || !free(chain, string)) continue;
        if (!best || fret < best.fret) best = { string, fret };
      }
      if (best) take(chain, best.string, best.fret, first.note.pitch);
      else lost(chain);
    }
  }

  for (const block of doc.blocks) {
    if (block.type !== 'score') continue;
    for (const span of block.spans) {
      if (span.kind !== 'hammerPull' && span.kind !== 'slide') continue;
      const a = plan.moves.get(span.fromNoteId ?? '');
      const z = plan.moves.get(span.toNoteId ?? '');
      if (a && z && a.string !== z.string) plan.lostSpans.push({ blockId: block.id, spanId: span.id, kind: span.kind });
    }
  }
  return plan;
}

/**
 * TAB-6, TAB-7: a new tuning or capo for an instrument, in every part that plays it. The interface shows
 * `planRetune` first; the notes it lists as unplayable are removed here (an event left empty becomes a rest).
 */
export const setTuning: Command<{ instrumentId: string; change: FrettedChange; mode: RetuneMode }> = (
  doc,
  args,
  ctx,
) => {
  const plan = planRetune(doc, args.instrumentId, args.change, args.mode);
  const instrument = doc.instruments.find((i) => i.id === args.instrumentId) ?? refuse('notFound');
  const fretted = instrument.fretted ?? refuse('notFretted');
  fretted.tuning = [...args.change.tuning];
  fretted.capo = args.change.capo;
  const touched = new Set<MusicEvent>();
  for (const chain of chainsOf(doc, args.instrumentId)) {
    for (const p of chain) {
      const move = plan.moves.get(p.note.id);
      if (!move) continue;
      p.note.string = move.string;
      p.note.fret = move.fret;
      p.note.pitch = { ...move.pitch };
      touched.add(p.event);
    }
  }
  for (const event of touched) event.notes.sort((a, b) => pitchToMidi(a.pitch) - pitchToMidi(b.pitch));
  for (const gone of plan.unplayable) {
    const reason = removeNote(doc, { noteId: gone.noteId }, ctx);
    if (reason) return reason;
  }
  return undefined;
};

// ---------------------------------------------------------------- the string of a note (TAB-10)

/**
 * Alt + ↑ ↓: the same sound on the next string up (direction −1, towards string 1) or down (+1) that can
 * play it and is free. Tied notes move with it.
 */
export const moveToString: Command<{ noteId: string; direction: 1 | -1 }> = (doc, args) => {
  const l = noteAt(doc, args.noteId);
  const instrument = doc.instruments.find((i) => i.id === l.part.instrumentId) ?? refuse('notFound');
  const fretted = instrument.fretted ?? refuse('notFretted');
  const from = l.note.string ?? refuse('notFretted');
  const chain = chainOf(doc, args.noteId, instrument.id);
  const sounding = soundingMidi(l.note.pitch, instrument);
  for (let string = from + args.direction; string >= 1 && string <= fretted.tuning.length; string += args.direction) {
    const fret = fretFor(fretted, string, sounding);
    if (fret === undefined || chain.some((p) => takenBy(p.event, chain).has(string))) continue;
    for (const p of chain) {
      p.note.string = string;
      p.note.fret = fret;
    }
    return undefined;
  }
  return refuse('noPlayableString');
};

// ---------------------------------------------------------------- techniques (TAB-8)

export type NoteTechnique = 'dead' | 'ghost' | 'vibrato' | 'harmonic' | 'bend';

/** A whole-tone bend: what B writes; kind and amount change in the properties panel. */
export const DEFAULT_BEND = { kind: 'bend', quarterTones: 4 } as const;

/**
 * X, G, V, A, B on the note under the cursor: dead note, ghost note and vibrato turn on and off; the
 * harmonic goes natural → artificial → none; B adds or removes a whole-tone bend.
 */
export const toggleNoteTechnique: Command<{ noteId: string; technique: NoteTechnique }> = (doc, args) => {
  const l = noteAt(doc, args.noteId);
  const instrument = doc.instruments.find((i) => i.id === l.part.instrumentId);
  if (instrument?.kind !== 'fretted') refuse('notFretted');
  const note = l.note;
  switch (args.technique) {
    case 'dead':
    case 'ghost':
    case 'vibrato':
      if (note[args.technique]) Reflect.deleteProperty(note, args.technique);
      else note[args.technique] = true;
      return undefined;
    case 'harmonic':
      if (note.harmonic === undefined) note.harmonic = 'natural';
      else if (note.harmonic === 'natural') note.harmonic = 'artificial';
      else delete note.harmonic;
      return undefined;
    case 'bend':
      if (note.bend) delete note.bend;
      else note.bend = { ...DEFAULT_BEND };
      return undefined;
  }
};

/**
 * H and S: a hammer-on or pull-off, or a slide, from the note to the note on the same string in the next
 * event of the voice. The same key again removes it. The app never writes the second note.
 */
export const toggleNoteSpan: Command<{ noteId: string; kind: 'hammerPull' | 'slide' }> = (doc, args, ctx) => {
  const l = noteAt(doc, args.noteId);
  const index = l.block.spans.findIndex((s) => s.kind === args.kind && s.fromNoteId === args.noteId);
  if (index >= 0) {
    l.block.spans.splice(index, 1);
    return undefined;
  }
  if (l.note.string === undefined) refuse('notFretted');
  const next = nextEventInVoice(l.part.measures, l.measureIndex, l.rowIndex, l.voiceIndex, l.eventIndex);
  const target = next?.notes.find((n) => n.string === l.note.string);
  if (!next || !target) refuse('noNoteOnString');
  return addSpan(
    doc,
    {
      blockId: l.block.id,
      kind: args.kind,
      fromEventId: l.event.id,
      toEventId: next.id,
      fromNoteId: l.note.id,
      toNoteId: target.id,
      side: 'auto',
    },
    ctx,
  );
};

/**
 * P and L: palm mute and let ring on the event. On an event right after one, the line grows; on an event
 * it already covers, the line gives that event back (shrinks, or splits in two).
 */
export const toggleEventSpan: Command<{ eventId: string; kind: 'palmMute' | 'letRing' }> = (doc, args, ctx) => {
  const l = eventAt(doc, args.eventId);
  if (l.event.type !== 'notes') refuse('invalidArguments');
  const block = score(doc, l.block.id);
  const order = voiceEvents(l.part, l.rowIndex, l.voiceIndex).map((x) => x.event.id);
  const at = (id: string): number => order.indexOf(id);
  const i = at(args.eventId);
  const ofKind = block.spans.filter((s) => s.kind === args.kind && at(s.fromEventId) >= 0 && at(s.toEventId) >= 0);
  const covering = ofKind.find((s) => at(s.fromEventId) <= i && i <= at(s.toEventId));
  const before = order[i - 1];
  const after = order[i + 1];
  if (covering) {
    const first = at(covering.fromEventId);
    const last = at(covering.toEventId);
    if (first === last) block.spans.splice(block.spans.indexOf(covering), 1);
    else if (i === last && before) covering.toEventId = before;
    else if (i === first && after) covering.fromEventId = after;
    else if (before && after) {
      block.spans.push({ ...covering, id: ctx.ids.next('s'), fromEventId: after });
      covering.toEventId = before;
    }
    return undefined;
  }
  let span = ofKind.find((s) => s.toEventId === before);
  if (span) span.toEventId = args.eventId;
  else {
    const reason = addSpan(
      doc,
      { blockId: block.id, kind: args.kind, fromEventId: args.eventId, toEventId: args.eventId, side: 'auto' },
      ctx,
    );
    if (reason) return reason;
    span = block.spans[block.spans.length - 1];
  }
  // A line that now touches the next one joins it.
  const following = ofKind.find((s) => s !== span && s.fromEventId === after);
  if (span && following) {
    span.toEventId = following.toEventId;
    block.spans.splice(block.spans.indexOf(following), 1);
  }
  return undefined;
};
