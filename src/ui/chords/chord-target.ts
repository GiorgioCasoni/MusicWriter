/**
 * What the chord dialog works on (interface § 2.5): the instrument the positions are for, the shape
 * already there, and how the result is written back. Every confirmation is one undo step.
 */
import type { ShapeDraft, ShapeTarget } from '../../core/chords/library';
import {
  addDiagram,
  editShape,
  type ProgressionChord,
  setDiagram,
  setEventChord,
  setLyricsChord,
  setProgressionChords,
  shapeUses,
} from '../../core/commands/chords';
import type { Command } from '../../core/commands/run';
import { locateEvent } from '../../core/model/query';
import type { ChordShape, MusicDocument } from '../../core/model/schema';
import { libraryKey, parseChordSymbol } from '../../core/theory/chord-symbols';
import { TUNINGS, type TuningKey } from '../../core/theory/tunings';
import { type ChordTarget, editorStore } from '../editor/store';

/** Instruments offered in the dialog (CHD-4), besides those of the document. */
export const PRESET_INSTRUMENTS: readonly TuningKey[] = [
  'standard',
  'sevenStandard',
  'bass4',
  'bass5',
  'ukulele',
  'mandolin',
  'banjoOpenG',
];

export type InstrumentChoice =
  | { key: `preset:${TuningKey}`; preset: TuningKey }
  | { key: `doc:${string}`; instrumentId: string; name: string; tuning: number[] }
  | { key: 'custom'; tuning: number[] }
  | { key: 'keyboard' };

export function targetOf(choice: InstrumentChoice): ShapeTarget {
  switch (choice.key) {
    case 'keyboard':
      return { kind: 'keyboard' };
    case 'custom':
      return { kind: 'fretted', tuning: choice.tuning };
    default:
      return 'preset' in choice
        ? { kind: 'fretted', tuning: [...TUNINGS[choice.preset]] }
        : { kind: 'fretted', tuning: choice.tuning };
  }
}

/** The fretted instruments of the document, each once. */
export function documentInstruments(doc: MusicDocument): InstrumentChoice[] {
  return doc.instruments.flatMap((i) =>
    i.fretted ? [{ key: `doc:${i.id}` as const, instrumentId: i.id, name: i.name, tuning: [...i.fretted.tuning] }] : [],
  );
}

const sameTuning = (a: readonly number[], b: readonly number[]): boolean =>
  a.length === b.length && a.every((v, i) => v === b[i]);

/** The choice that fits a shape or a tuning: a document instrument, a preset, or a custom tuning. */
export function choiceForTuning(doc: MusicDocument, tuning: readonly number[]): InstrumentChoice {
  const own = documentInstruments(doc).find((c) => 'tuning' in c && sameTuning(c.tuning, tuning));
  if (own) return own;
  const preset = PRESET_INSTRUMENTS.find((key) => sameTuning(TUNINGS[key], tuning));
  return preset ? { key: `preset:${preset}`, preset } : { key: 'custom', tuning: [...tuning] };
}

/** Remembered between dialogs: the instrument chosen last for diagrams and progressions. */
let lastChoice: InstrumentChoice = { key: 'preset:standard', preset: 'standard' };

export interface DialogStart {
  symbol: string;
  choice: InstrumentChoice;
  /** The shape the target has now, if any. */
  shape?: ChordShape;
  /** The target can hold a symbol without diagram. */
  nameOnlyAllowed: boolean;
}

/** What the dialog shows when it opens for a target. */
export function dialogStart(doc: MusicDocument, target: ChordTarget): DialogStart | undefined {
  const shapeById = (id: string | undefined) => (id ? doc.shapes.find((s) => s.id === id) : undefined);
  const fromShape = (shape: ChordShape | undefined, fallback: InstrumentChoice): InstrumentChoice =>
    !shape ? fallback : shape.kind === 'keyboard' ? { key: 'keyboard' } : choiceForTuning(doc, shape.tuning);
  switch (target.kind) {
    case 'event': {
      const l = locateEvent(doc, target.eventId);
      if (!l) return undefined;
      const instrument = doc.instruments.find((i) => i.id === l.part.instrumentId);
      const ofPart: InstrumentChoice =
        instrument?.fretted !== undefined
          ? choiceForTuning(doc, instrument.fretted.tuning)
          : instrument?.kind === 'keyboard'
            ? { key: 'keyboard' }
            : lastChoice;
      const shape = shapeById(l.event.chord?.shapeId);
      return {
        symbol: l.event.chord?.symbol ?? '',
        choice: fromShape(shape, ofPart),
        ...(shape ? { shape } : {}),
        nameOnlyAllowed: true,
      };
    }
    case 'newDiagram':
      return { symbol: '', choice: lastChoice, nameOnlyAllowed: false };
    case 'diagram': {
      const block = doc.blocks.find((b) => b.id === target.blockId);
      const item = block?.type === 'diagrams' ? block.items.find((i) => i.id === target.itemId) : undefined;
      const shape = shapeById(item?.shapeId);
      if (!shape) return undefined;
      return { symbol: shape.symbol, choice: fromShape(shape, lastChoice), shape, nameOnlyAllowed: false };
    }
    case 'progression': {
      const block = doc.blocks.find((b) => b.id === target.blockId);
      const measure = block?.type === 'progression' ? block.measures.find((m) => m.id === target.measureId) : undefined;
      const chord = measure?.chords[target.chordIndex];
      if (!chord) return undefined;
      const shape = shapeById(chord.shapeId);
      return {
        symbol: chord.symbol ?? '',
        choice: fromShape(shape, lastChoice),
        ...(shape ? { shape } : {}),
        nameOnlyAllowed: true,
      };
    }
    case 'lyrics': {
      const block = doc.blocks.find((b) => b.id === target.blockId);
      const chord =
        block?.type === 'lyrics'
          ? block.sections.flatMap((x) => x.lines.flatMap((l) => l.chords)).find((c) => c.id === target.chordId)
          : undefined;
      if (!chord) return undefined;
      const shape = shapeById(chord.shapeId);
      return {
        symbol: chord.symbol,
        choice: fromShape(shape, lastChoice),
        ...(shape ? { shape } : {}),
        nameOnlyAllowed: true,
      };
    }
  }
}

const sameChord = (a: string, b: string): boolean => {
  const x = parseChordSymbol(a);
  const y = parseChordSymbol(b);
  return x && y ? libraryKey(x) === libraryKey(y) : a.trim() === b.trim();
};

/**
 * A shape of the same chord is corrected in place, wherever it is used; a different chord
 * gets a shape of its own. Returns how many places a correction would reach.
 */
export function correctionReach(doc: MusicDocument, start: DialogStart, symbol: string): number {
  return start.shape && sameChord(start.shape.symbol, symbol) ? shapeUses(doc, start.shape.id) : 0;
}

export interface DialogResult {
  symbol: string;
  /** Null: the name only, without diagram. */
  shape: ShapeDraft | null;
  choice: InstrumentChoice;
}

/** Writes the result to the target, in one undo step. Returns false when a command refused. */
export function applyChord(target: ChordTarget, start: DialogStart, result: DialogResult): boolean {
  const editor = editorStore.getState();
  const doc = editor.doc;
  if (!doc) return false;
  if (target.kind !== 'event') lastChoice = result.choice;
  const symbol = result.symbol.trim();
  const draft = result.shape && { ...result.shape, symbol };
  const correct = draft && start.shape && sameChord(start.shape.symbol, symbol) ? start.shape.id : undefined;
  const command: Command<null> = (draft_, _args, ctx) => {
    if (correct && draft) {
      const reason = editShape(draft_, { shapeId: correct, draft }, ctx);
      if (reason) return reason;
    }
    const shape = correct ? { shapeId: correct } : draft ? { draft } : undefined;
    switch (target.kind) {
      case 'event':
        return setEventChord(
          draft_,
          {
            eventId: target.eventId,
            chord: shape ? { symbol, shape, showDiagram: true } : { symbol, showDiagram: false },
          },
          ctx,
        );
      case 'newDiagram':
        return shape ? addDiagram(draft_, { blockId: target.blockId, shape }, ctx) : undefined;
      case 'diagram':
        return shape ? setDiagram(draft_, { blockId: target.blockId, itemId: target.itemId, shape }, ctx) : undefined;
      case 'progression': {
        const block = draft_.blocks.find((b) => b.id === target.blockId);
        const measure =
          block?.type === 'progression' ? block.measures.find((m) => m.id === target.measureId) : undefined;
        if (!measure) return undefined;
        const chords: ProgressionChord[] = measure.chords.map((c, i) =>
          i === target.chordIndex
            ? { symbol: symbol || null, beats: c.beats, shape: shape ?? null }
            : { symbol: c.symbol, beats: c.beats },
        );
        return setProgressionChords(draft_, { blockId: target.blockId, measureId: target.measureId, chords }, ctx);
      }
      case 'lyrics':
        // The diagram goes to every chord of the song with the same symbol.
        return setLyricsChord(
          draft_,
          { blockId: target.blockId, chordId: target.chordId, symbol, shape: shape ?? null, everywhere: true },
          ctx,
        );
    }
  };
  if (!editor.dispatch(command, null)) return false;
  if (target.kind === 'newDiagram') {
    const block = editorStore.getState().doc?.blocks.find((b) => b.id === target.blockId);
    const added = block?.type === 'diagrams' ? block.items.at(-1) : undefined;
    if (added) editor.focusBlock({ blockId: target.blockId, itemId: added.id });
  }
  return true;
}
