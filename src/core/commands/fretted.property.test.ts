/**
 * After every command, pitch and fret agree on every note of a fretted instrument,
 * with 6 and 7 strings, with and without a capo. 1 000 random sequences of 50 commands; the tuning and the
 * capo change during the sequences too, in both TAB-7 modes.
 */
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { serializeDocument } from '../file/document-file';
import { emptyHistory, record, undo } from '../history/history';
import { createIdGenerator } from '../ids';
import { moveNotes, setDurations, toggleTie } from '../input/edit';
import { writeFret } from '../input/tab';
import { eventOnsets, measureDurations } from '../model/invariants';
import { soundingMidi } from '../model/pitch';
import type { Duration, MusicDocument, MusicEvent, Pitch, ScoreBlock } from '../model/schema';
import { emptyDocument, GUITAR } from '../testing';
import { maxFret } from '../theory/fretboard';
import { TUNINGS, tuningsFor } from '../theory/tunings';
import { copyEvents, pasteEvents } from './clipboard';
import { deleteEvent, insertEvent } from './events';
import { moveToString, setTuning, toggleEventSpan, toggleNoteSpan, toggleNoteTechnique } from './fretted';
import { insertMeasures } from './measures';
import { addNote, removeNote, setPitch, setStringFret } from './notes';
import { type Command, run } from './run';

const SEQUENCES = 1000;
const LENGTH = 50;

class Random {
  constructor(private state: number) {}
  next(): number {
    this.state = (Math.imul(this.state ^ (this.state >>> 15), 2246822507) + 0x9e3779b9) | 0;
    return (this.state >>> 0) / 2 ** 32;
  }
  int(n: number): number {
    return Math.floor(this.next() * n);
  }
  pick<T>(items: readonly T[]): T | undefined {
    return items[this.int(items.length)];
  }
}

interface Step {
  name: string;
  command: Command<never>;
  args: unknown;
}
const step = <A>(name: string, command: Command<A>, args: A): Step => ({ name, command, args });

interface Setup {
  strings: 6 | 7;
  capo: number;
}

function start(setup: Setup): MusicDocument {
  const doc = emptyDocument();
  const gtr = doc.instruments.find((i) => i.id === GUITAR.id);
  if (!gtr?.fretted) throw new Error('no guitar');
  gtr.fretted.tuning = [...(setup.strings === 6 ? TUNINGS.standard : TUNINGS.sevenStandard)];
  gtr.fretted.capo = setup.capo;
  return doc;
}

const guitarBlock = (doc: MusicDocument): ScoreBlock => {
  const b = doc.blocks.find((x) => x.type === 'score');
  if (b?.type !== 'score') throw new Error('no score');
  return b;
};

/** Every event of the guitar part, with its measure. */
function guitarEvents(doc: MusicDocument): { event: MusicEvent; measureIndex: number; voiceIndex: number }[] {
  const part = guitarBlock(doc).parts.find((p) => p.id === 'G');
  return (part?.measures ?? []).flatMap((m, measureIndex) =>
    (m.rows[0]?.voices ?? []).flatMap((v, voiceIndex) =>
      v.events.map((event) => ({ event, measureIndex, voiceIndex })),
    ),
  );
}

const DURATIONS: Duration[] = [1, 2, 4, 8, 16].flatMap((base) => [0, 1].map((dots) => ({ base, dots }) as Duration));
const STEPS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'] as const;

function generate(doc: MusicDocument, r: Random): Step | undefined {
  const block = guitarBlock(doc);
  const gtr = doc.instruments.find((i) => i.id === GUITAR.id);
  const strings = gtr?.fretted?.tuning.length ?? 6;
  const all = guitarEvents(doc);
  const at = r.pick(all);
  const withNotes = all.filter((x) => x.event.type === 'notes');
  const noted = r.pick(withNotes);
  const note = noted?.event.notes[r.int(noted.event.notes.length)];
  const pitch = (): Pitch => ({ step: r.pick(STEPS) ?? 'C', alter: r.int(3) - 1, octave: 3 + r.int(4) });
  const duration = (): Duration => r.pick(DURATIONS) ?? { base: 4, dots: 0 };
  const measureIndex = r.int(block.measures.length);
  const lengths = measureDurations(block.measures);
  const length = lengths[measureIndex] ?? [1, 1];
  const voiceIndex = r.int(4) === 0 ? 1 : 0;
  const voice = block.parts.find((p) => p.id === 'G')?.measures[measureIndex]?.rows[0]?.voices[voiceIndex];
  const onsets = voice ? eventOnsets(voice, length) : [];
  const onset =
    r.int(2) === 0 && onsets.length > 0
      ? (r.pick(onsets) ?? ([0, 1] as [number, number]))
      : ([r.int(Math.max(1, Math.floor((length[0] * 8) / length[1]))), 8] as [number, number]);
  const address = {
    blockId: block.id,
    partId: 'G',
    measureId: block.measures[measureIndex]?.id ?? '',
    rowId: 'rg',
    voiceIndex,
  };
  const tuning = (): number[] => {
    const named = tuningsFor(strings);
    const n = r.int(4) === 0 ? strings + (r.int(2) === 0 ? 1 : -1) : strings;
    if (n === strings && r.int(2) === 0) return [...TUNINGS[r.pick(named) ?? 'standard']];
    return Array.from({ length: n }, (_, k) => 66 - 5 * k - r.int(4));
  };
  const kinds: (() => Step | undefined)[] = [
    () =>
      step('writeFret', writeFret, {
        ...address,
        onset,
        string: 1 + r.int(strings + 1),
        fret: r.int(26),
        duration: duration(),
      }),
    () =>
      step('writeFret', writeFret, {
        ...address,
        onset,
        string: 1 + r.int(strings),
        fret: r.int(13),
        duration: duration(),
      }),
    () =>
      step('insertEvent', insertEvent, {
        ...address,
        onset,
        duration: duration(),
        content: { type: 'notes', notes: [{ pitch: pitch() }, ...(r.int(2) === 0 ? [{ pitch: pitch() }] : [])] },
      }),
    () => noted && step('addNote', addNote, { eventId: noted.event.id, note: { pitch: pitch() } }),
    () => note && step('setPitch', setPitch, { noteId: note.id, pitch: pitch() }),
    () =>
      note && step('setStringFret', setStringFret, { noteId: note.id, string: 1 + r.int(strings), fret: r.int(20) }),
    () =>
      note &&
      step('moveNotes', moveNotes, {
        noteIds: [note.id],
        move: r.pick(['step', 'semitone', 'octave'] as const) ?? 'step',
        delta: r.int(2) === 0 ? 1 : -1,
      }),
    () => note && step('moveToString', moveToString, { noteId: note.id, direction: r.int(2) === 0 ? 1 : -1 }),
    () =>
      step('setTuning', setTuning, {
        instrumentId: GUITAR.id,
        change: { tuning: tuning(), capo: r.int(6) },
        mode: r.int(2) === 0 ? 'keepFrets' : 'keepSounds',
      }),
    () =>
      note &&
      step('toggleNoteTechnique', toggleNoteTechnique, {
        noteId: note.id,
        technique: r.pick(['dead', 'ghost', 'vibrato', 'harmonic', 'bend'] as const) ?? 'dead',
      }),
    () =>
      note &&
      step('toggleNoteSpan', toggleNoteSpan, {
        noteId: note.id,
        kind: r.int(2) === 0 ? 'hammerPull' : 'slide',
      }),
    () =>
      noted &&
      step('toggleEventSpan', toggleEventSpan, {
        eventId: noted.event.id,
        kind: r.int(2) === 0 ? 'palmMute' : 'letRing',
      }),
    () => noted && step('toggleTie', toggleTie, { eventId: noted.event.id }),
    () => at && step('setDurations', setDurations, { eventIds: [at.event.id], duration: duration() }),
    () => at && step('deleteEvent', deleteEvent, { eventId: at.event.id }),
    () => note && step('removeNote', removeNote, { noteId: note.id }),
    () => {
      if (!noted) return undefined;
      const clip = copyEvents(doc, [noted.event.id]);
      return clip.ok ? step('pasteEvents', pasteEvents, { ...address, onset, clip: clip.value }) : undefined;
    },
    () => step('insertMeasures', insertMeasures, { blockId: block.id, index: r.int(3), count: 1 }),
  ];
  return r.pick(kinds)?.();
}

/** The criterion itself: tuning + capo + fret = sounding pitch, and the fret is on the neck. */
function checkFrets(doc: MusicDocument): string[] {
  const gtr = doc.instruments.find((i) => i.id === GUITAR.id);
  const fretted = gtr?.fretted;
  if (!gtr || !fretted) return ['no guitar'];
  const problems: string[] = [];
  for (const { event } of guitarEvents(doc)) {
    for (const note of event.notes) {
      const open = fretted.tuning[(note.string ?? 0) - 1];
      if (open === undefined || note.fret === undefined) {
        problems.push(`${note.id}: no string or fret`);
        continue;
      }
      if (note.fret < 0 || note.fret > maxFret(fretted)) problems.push(`${note.id}: fret ${String(note.fret)}`);
      if (open + fretted.capo + note.fret !== soundingMidi(note.pitch, gtr))
        problems.push(`${note.id}: pitch and fret disagree`);
    }
  }
  return problems;
}

const SETUPS: Setup[] = [
  { strings: 6, capo: 0 },
  { strings: 6, capo: 3 },
  { strings: 7, capo: 0 },
  { strings: 7, capo: 3 },
];

describe('pitch and fret after every command', () => {
  it(`${String(SEQUENCES)} sequences of ${String(LENGTH)} commands, 6 and 7 strings, with and without capo`, () => {
    const applied = new Map<string, number>();
    let notesChecked = 0;
    void fc.assert(
      fc.property(
        fc.constantFrom(...SETUPS),
        fc.array(fc.integer(), { minLength: LENGTH, maxLength: LENGTH }),
        (setup, seeds) => {
          const original = start(setup);
          const before = serializeDocument(original);
          const ctx = { ids: createIdGenerator(original) };
          let doc = original;
          let history = emptyHistory();
          for (const seed of seeds) {
            const s = generate(doc, new Random(seed));
            if (!s) continue;
            const text = JSON.stringify(doc);
            const result = run(doc, s.command, s.args as never, ctx);
            if (!result.ok) {
              expect(JSON.stringify(doc), `${s.name} refused but changed the document`).toBe(text);
              continue;
            }
            applied.set(s.name, (applied.get(s.name) ?? 0) + 1);
            doc = result.value.doc;
            history = record(history, result.value);
            expect(checkFrets(doc), `after ${s.name}`).toEqual([]);
            notesChecked += guitarEvents(doc).reduce((n, x) => n + x.event.notes.length, 0);
          }
          let back = { history, doc };
          for (let u = undo(back.history, back.doc); u; u = undo(back.history, back.doc)) {
            back = u;
            expect(checkFrets(back.doc)).toEqual([]);
          }
          expect(serializeDocument(back.doc)).toBe(before);
        },
      ),
      { numRuns: SEQUENCES, seed: 20261221 },
    );
    expect(notesChecked).toBeGreaterThan(10_000);
    expect([...applied.keys()].sort()).toEqual(
      [
        'addNote',
        'deleteEvent',
        'insertEvent',
        'insertMeasures',
        'moveNotes',
        'moveToString',
        'pasteEvents',
        'removeNote',
        'setDurations',
        'setPitch',
        'setStringFret',
        'setTuning',
        'toggleEventSpan',
        'toggleNoteSpan',
        'toggleNoteTechnique',
        'toggleTie',
        'writeFret',
      ].sort(),
    );
  }, 600_000);
});
