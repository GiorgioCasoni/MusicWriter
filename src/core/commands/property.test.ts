/**
 * Random sequences of commands keep the document valid after every command,
 * and undoing everything gives back the original byte for byte.
 */
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { serializeDocument } from '../file/document-file';
import { emptyHistory, record, redo, undo } from '../history/history';
import { createIdGenerator } from '../ids';
import { measureDurations } from '../model/invariants';
import type { Duration, MusicDocument, MusicEvent, Pitch, ScoreBlock } from '../model/schema';
import { emptyDocument, loadExample } from '../testing';
import { libraryPositions, type ShapeDraft } from '../chords/library';
import { addBlock, duplicateBlock, moveBlock, removeBlock, setMeta } from './blocks';
import {
  addDiagram,
  editShape,
  insertProgressionMeasures,
  moveDiagram,
  moveProgressionMeasure,
  newDiagramsBlock,
  newProgressionBlock,
  removeDiagram,
  removeProgressionMeasures,
  setDiagram,
  setEventChord,
  setLyricsChord,
  setProgressionChords,
  setProgressionMeasure,
  setProgressionTime,
  type ShapeRef,
} from './chords';
import { clearMeasures, copyEvents, copyMeasures, pasteEvents, pasteMeasures } from './clipboard';
import { createTuplet, deleteEvent, insertEvent, removeTuplet, setDuration } from './events';
import {
  addChordAnchor,
  editLyricsText,
  mergeLyricsLines,
  mergeLyricsSection,
  moveChordAnchor,
  moveLyricsSection,
  removeChordsInRange,
  replaceLyricsRange,
  setLyricsSectionLabel,
  splitLyricsLine,
  splitLyricsSection,
} from './lyrics';
import { insertMeasures, removeMeasures, setKey, setPickup, setTimeSignature } from './measures';
import { addNote, removeNote, setEventProperties, setNoteProperties, setPitch, setStringFret } from './notes';
import { type Command, run } from './run';
import { addPart, addSpan, addVoice, removePart, removeSpan, removeVoice } from './structure';

const SEQUENCES = 1000;
const LENGTH = 50;

/** Small deterministic generator, so that fast-check can replay and shrink a failing sequence. */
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
const step = <A>(name: string, command: Command<A>, args: A): Step => ({
  name,
  command: command,
  args,
});

const scores = (doc: MusicDocument): ScoreBlock[] => doc.blocks.filter((b): b is ScoreBlock => b.type === 'score');

interface Place {
  block: ScoreBlock;
  partIndex: number;
  measureIndex: number;
  rowIndex: number;
  voiceIndex: number;
  event: MusicEvent;
}

function places(doc: MusicDocument): Place[] {
  const result: Place[] = [];
  for (const block of scores(doc)) {
    block.parts.forEach((part, partIndex) => {
      part.measures.forEach((m, measureIndex) => {
        m.rows.forEach((row, rowIndex) => {
          row.voices.forEach((voice, voiceIndex) => {
            for (const event of voice.events)
              result.push({ block, partIndex, measureIndex, rowIndex, voiceIndex, event });
          });
        });
      });
    });
  }
  return result;
}

const DURATIONS: Duration[] = [1, 2, 4, 8, 16].flatMap((base) => [0, 1].map((dots) => ({ base, dots }) as Duration));
const STEPS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'] as const;
const GUITAR_TUNING = [64, 59, 55, 50, 45, 40];
/** Shapes to draw from: guitar, seven strings, ukulele, keyboard. */
const DRAFTS: ShapeDraft[] = [
  ...libraryPositions('Am7', { kind: 'fretted', tuning: GUITAR_TUNING }).slice(0, 2),
  ...libraryPositions('F', { kind: 'fretted', tuning: GUITAR_TUNING }).slice(0, 2),
  ...libraryPositions('G7', { kind: 'fretted', tuning: [...GUITAR_TUNING, 35] }).slice(0, 1),
  ...libraryPositions('C', { kind: 'fretted', tuning: [69, 64, 60, 67] }).slice(0, 1),
  ...libraryPositions('Cmaj7', { kind: 'keyboard' }).slice(0, 2),
];

function generate(doc: MusicDocument, r: Random): Step | undefined {
  const all = places(doc);
  const at = r.pick(all);
  const note = at?.event.notes[r.int(at.event.notes.length)];
  const pitch = (): Pitch => ({ step: r.pick(STEPS) ?? 'C', alter: r.int(3) - 1, octave: 2 + r.int(5) });
  const duration = (): Duration => r.pick(DURATIONS) ?? { base: 4, dots: 0 };
  const address = () => {
    if (!at) return undefined;
    const part = at.block.parts[at.partIndex];
    const length = measureDurations(at.block.measures)[at.measureIndex] ?? [1, 1];
    const sixteenths = Math.max(1, Math.floor((length[0] * 16) / length[1]));
    return {
      blockId: at.block.id,
      partId: part?.id ?? '',
      measureId: at.block.measures[at.measureIndex]?.id ?? '',
      rowId: part?.rows[at.rowIndex]?.id ?? '',
      voiceIndex: at.voiceIndex,
      onset: [r.int(sixteenths), 16] as [number, number],
    };
  };
  const a = address();
  const block = at?.block;
  const measureId = block?.measures[r.int(block.measures.length)]?.id ?? '';
  const lyrics = doc.blocks.flatMap((b) =>
    b.type === 'lyrics' ? b.sections.flatMap((s) => s.lines.map((l) => ({ b, l }))) : [],
  );
  const line = r.pick(lyrics);
  const other = r.pick(all.filter((p) => at && p.block === at.block && p.partIndex === at.partIndex));
  const shapeRef = (): ShapeRef => {
    const existing = r.pick(doc.shapes);
    return existing && r.int(2) === 0
      ? { shapeId: existing.id }
      : { draft: r.pick(DRAFTS) ?? (DRAFTS[0] as ShapeDraft) };
  };
  const diagramsBlock = r.pick(doc.blocks.filter((b) => b.type === 'diagrams'));
  const item = diagramsBlock && r.pick(diagramsBlock.items);
  const progression = r.pick(doc.blocks.filter((b) => b.type === 'progression'));
  const bar = progression && r.pick(progression.measures);
  const newId = (): string => `t${String(r.int(1e9))}`;
  const kinds = [
    () =>
      a &&
      step('insertEvent', insertEvent, {
        ...a,
        duration: duration(),
        content:
          r.int(3) === 0
            ? { type: a.voiceIndex > 0 && r.int(2) === 0 ? 'space' : 'rest' }
            : {
                type: 'notes',
                notes:
                  r.int(3) === 0
                    ? [{ string: 1 + r.int(7), fret: r.int(13) }]
                    : [{ pitch: pitch() }, ...(r.int(3) === 0 ? [{ pitch: pitch() }] : [])],
              },
      }),
    () =>
      a &&
      step('insertEvent', insertEvent, {
        ...a,
        duration: duration(),
        content: { type: 'notes', notes: [{ pitch: pitch() }] },
      }),
    () => at && step('setDuration', setDuration, { eventId: at.event.id, duration: duration() }),
    () => at && step('deleteEvent', deleteEvent, { eventId: at.event.id }),
    () => at && step('addNote', addNote, { eventId: at.event.id, note: { pitch: pitch() } }),
    () => note && step('removeNote', removeNote, { noteId: note.id }),
    () => note && step('setPitch', setPitch, { noteId: note.id, pitch: pitch() }),
    () => note && step('setStringFret', setStringFret, { noteId: note.id, string: 1 + r.int(7), fret: r.int(15) }),
    () =>
      note &&
      step('setNoteProperties', setNoteProperties, {
        noteId: note.id,
        properties: r.int(2) ? { tieToNext: true } : { ghost: r.int(2) ? true : null },
      }),
    () =>
      at &&
      step('setEventProperties', setEventProperties, {
        eventId: at.event.id,
        properties: r.int(2)
          ? { dynamic: 'mf' }
          : { articulations: ['staccato'], chord: { symbol: 'Am', showDiagram: false } },
      }),
    () =>
      a &&
      step('createTuplet', createTuplet, {
        ...a,
        actual: 3,
        normal: 2,
        unit: r.pick(DURATIONS.filter((d) => d.dots === 0 && d.base >= 4)) ?? { base: 8, dots: 0 },
      }),
    () => {
      const tuplet = r.pick(
        scores(doc).flatMap((b) =>
          b.parts.flatMap((p) =>
            p.measures.flatMap((m) => m.rows.flatMap((row) => row.voices.flatMap((v) => v.tuplets))),
          ),
        ),
      );
      return tuplet && step('removeTuplet', removeTuplet, { tupletId: tuplet.id });
    },
    () => a && step('addVoice', addVoice, a),
    () => a && step('removeVoice', removeVoice, { ...a, voiceIndex: r.int(4) }),
    () =>
      block &&
      step('insertMeasures', insertMeasures, {
        blockId: block.id,
        index: r.int(block.measures.length + 1),
        count: 1 + r.int(2),
      }),
    () =>
      block &&
      step('removeMeasures', removeMeasures, { blockId: block.id, index: r.int(block.measures.length), count: 1 }),
    () =>
      block &&
      step('setTimeSignature', setTimeSignature, {
        blockId: block.id,
        measureId,
        time:
          r.pick([
            { beats: 2, beatType: 4 },
            { beats: 3, beatType: 4 },
            { beats: 4, beatType: 4 },
            { beats: 6, beatType: 8 },
            { beats: 5, beatType: 8 },
          ] as const) ?? null,
      }),
    () =>
      block &&
      step('setPickup', setPickup, {
        blockId: block.id,
        measureId,
        actualDuration: r.int(3) === 0 ? null : [1 + r.int(3), 8],
      }),
    () =>
      block &&
      step('setKey', setKey, {
        blockId: block.id,
        measureId,
        key: r.int(4) === 0 ? null : { fifths: r.int(15) - 7, mode: 'major' },
      }),
    () =>
      at &&
      other &&
      step('addSpan', addSpan, {
        blockId: at.block.id,
        kind: r.pick(['slur', 'crescendo', 'hammerPull'] as const) ?? 'slur',
        side: 'auto',
        fromEventId: at.event.id,
        toEventId: other.event.id,
        ...(at.event.notes[0] && other.event.notes[0]
          ? { fromNoteId: at.event.notes[0].id, toNoteId: other.event.notes[0].id }
          : {}),
      }),
    () => {
      const span = block && r.pick(block.spans);
      return block && span && step('removeSpan', removeSpan, { blockId: block.id, spanId: span.id });
    },
    () => {
      if (!line) return undefined;
      const start = r.int(line.l.text.length + 1);
      const end = start + r.int(line.l.text.length - start + 1);
      return step('editLyricsText', editLyricsText, {
        blockId: line.b.id,
        lineId: line.l.id,
        start,
        end,
        text: r.pick(['', 'a', 'freddo ', '😀', 'é']) ?? '',
      });
    },
    () =>
      line &&
      step('splitLyricsLine', splitLyricsLine, {
        blockId: line.b.id,
        lineId: line.l.id,
        at: r.int(line.l.text.length + 1),
      }),
    () => line && step('mergeLyricsLines', mergeLyricsLines, { blockId: line.b.id, lineId: line.l.id }),
    () => {
      const other = lyrics.filter((x) => line && x.b === line.b);
      const end = r.pick(other);
      if (!line || !end) return undefined;
      const [from, to] = other.indexOf(end) < other.indexOf(line) ? [end, line] : [line, end];
      const fromAt = r.int(from.l.text.length + 1);
      const toAt = from === to ? fromAt + r.int(to.l.text.length - fromAt + 1) : r.int(to.l.text.length + 1);
      return step('replaceLyricsRange', replaceLyricsRange, {
        blockId: line.b.id,
        from: { lineId: from.l.id, at: fromAt },
        to: { lineId: to.l.id, at: toAt },
        text: r.pick(['', 'a', 'uno\ndue', '\n', '🇮🇹 è']) ?? '',
      });
    },
    () => {
      if (line?.b.type !== 'lyrics') return undefined;
      const chord = r.pick(line.l.chords);
      return chord
        ? step('moveChordAnchor', moveChordAnchor, {
            blockId: line.b.id,
            chordId: chord.id,
            at: r.int(line.l.text.length + 2),
            ...(r.int(2) ? { lineId: r.pick(lyrics.filter((x) => x.b === line.b))?.l.id ?? line.l.id } : {}),
          })
        : undefined;
    },
    () =>
      line &&
      step('removeChordsInRange', removeChordsInRange, {
        blockId: line.b.id,
        from: { lineId: line.l.id, at: 0 },
        to: { lineId: line.l.id, at: line.l.text.length },
      }),
    () =>
      line && step('splitLyricsSection', splitLyricsSection, { blockId: line.b.id, lineId: line.l.id, label: 'Rit.' }),
    () => {
      if (line?.b.type !== 'lyrics') return undefined;
      const section = r.pick(line.b.sections);
      if (!section) return undefined;
      const kind = r.int(3);
      if (kind === 0)
        return step('setLyricsSectionLabel', setLyricsSectionLabel, {
          blockId: line.b.id,
          sectionId: section.id,
          label: 'Bridge',
        });
      if (kind === 1)
        return step('mergeLyricsSection', mergeLyricsSection, { blockId: line.b.id, sectionId: section.id });
      return step('moveLyricsSection', moveLyricsSection, {
        blockId: line.b.id,
        sectionId: section.id,
        index: r.int(line.b.sections.length),
      });
    },
    () => {
      if (line?.b.type !== 'lyrics') return undefined;
      const chord = r.pick(line.b.sections.flatMap((x) => x.lines.flatMap((l) => l.chords)));
      return chord
        ? step('setLyricsChord', setLyricsChord, {
            blockId: line.b.id,
            chordId: chord.id,
            symbol: r.pick(['G', 'Am7']) ?? 'G',
            shape: r.int(2) ? shapeRef() : null,
            everywhere: r.int(2) === 0,
          })
        : undefined;
    },
    () =>
      line &&
      step('addChordAnchor', addChordAnchor, {
        blockId: line.b.id,
        lineId: line.l.id,
        at: r.int(line.l.text.length + 3),
        symbol: 'G',
      }),
    () => {
      if (!block || !a) return undefined;
      const clip = copyMeasures(doc, { blockId: block.id, partIds: [a.partId], measureId, count: 1 });
      return clip.ok
        ? step('pasteMeasures', pasteMeasures, {
            blockId: block.id,
            partId: r.pick(block.parts)?.id ?? '',
            measureId: r.pick(block.measures)?.id ?? '',
            clip: clip.value,
          })
        : undefined;
    },
    () => {
      if (!at || !a) return undefined;
      const clip = copyEvents(doc, [at.event.id]);
      const target = r.pick(all);
      const t = target && {
        ...a,
        partId: target.block.parts[target.partIndex]?.id ?? '',
        measureId: target.block.measures[target.measureIndex]?.id ?? '',
        rowId: target.block.parts[target.partIndex]?.rows[target.rowIndex]?.id ?? '',
        voiceIndex: target.voiceIndex,
        blockId: target.block.id,
        onset: [0, 1] as [number, number],
      };
      return clip.ok && t ? step('pasteEvents', pasteEvents, { ...t, clip: clip.value }) : undefined;
    },
    () =>
      a &&
      step('clearMeasures', clearMeasures, {
        blockId: a.blockId,
        partIds: [a.partId],
        measureId: a.measureId,
        count: 1,
      }),
    () => {
      const b = r.pick(doc.blocks);
      return (
        b &&
        step(r.int(2) ? 'duplicateBlock' : 'removeBlock', r.int(2) ? duplicateBlock : removeBlock, { blockId: b.id })
      );
    },
    () => {
      const b = r.pick(doc.blocks);
      return b && step('moveBlock', moveBlock, { blockId: b.id, index: r.int(doc.blocks.length) });
    },
    () =>
      block &&
      step('addPart', addPart, {
        blockId: block.id,
        instrument: { id: r.pick(doc.instruments)?.id ?? '' },
        name: 'X',
        shortName: '',
        view: 'staff',
        clefs: ['treble'],
      }),
    () => block && step('removePart', removePart, { blockId: block.id, partId: r.pick(block.parts)?.id ?? '' }),
    () => step('setMeta', setMeta, { meta: { title: r.pick(['', 'A', 'Canzone']) ?? '' } }),
    // Chords.
    () =>
      at &&
      step('setEventChord', setEventChord, {
        eventId: at.event.id,
        chord:
          r.int(4) === 0
            ? null
            : r.int(2)
              ? { symbol: r.pick(['Am7', 'Lam7', 'C/G', 'Xyz']) ?? 'C', showDiagram: false }
              : { symbol: 'Am7', shape: shapeRef(), showDiagram: r.int(2) === 0 },
      }),
    () =>
      step('addBlock', addBlock, {
        block: r.int(2) ? newDiagramsBlock(newId()) : newProgressionBlock(newId(), newId),
        index: r.int(doc.blocks.length + 1),
      }),
    () =>
      diagramsBlock &&
      step('addDiagram', addDiagram, {
        blockId: diagramsBlock.id,
        shape: shapeRef(),
        ...(r.int(2) ? { caption: 'Intro' } : {}),
        index: r.int(diagramsBlock.items.length + 1),
      }),
    () =>
      diagramsBlock &&
      item &&
      step('setDiagram', setDiagram, {
        blockId: diagramsBlock.id,
        itemId: item.id,
        ...(r.int(2) ? { shape: shapeRef() } : { caption: r.pick(['', 'Strofa']) ?? '' }),
      }),
    () => diagramsBlock && item && step('removeDiagram', removeDiagram, { blockId: diagramsBlock.id, itemId: item.id }),
    () =>
      diagramsBlock &&
      item &&
      step('moveDiagram', moveDiagram, {
        blockId: diagramsBlock.id,
        itemId: item.id,
        index: r.int(diagramsBlock.items.length),
      }),
    () => {
      const shape = r.pick(doc.shapes);
      const draft = r.pick(DRAFTS.filter((d) => d.kind === shape?.kind));
      return shape && draft && step('editShape', editShape, { shapeId: shape.id, draft });
    },
    () => {
      if (!progression || !bar) return undefined;
      const beats = progression.time.beats;
      const first = 1 + r.int(beats);
      const chords =
        first === beats
          ? [{ symbol: r.pick(['C', 'Re7', null]) ?? null, beats }]
          : [
              { symbol: 'Am7', beats: first, ...(r.int(2) ? { shape: shapeRef() } : {}) },
              { symbol: r.pick(['G', null]) ?? null, beats: beats - first },
            ];
      return step('setProgressionChords', setProgressionChords, { blockId: progression.id, measureId: bar.id, chords });
    },
    () =>
      progression &&
      step('insertProgressionMeasures', insertProgressionMeasures, {
        blockId: progression.id,
        index: r.int(progression.measures.length + 1),
        count: 1 + r.int(2),
      }),
    () =>
      progression &&
      bar &&
      step('removeProgressionMeasures', removeProgressionMeasures, { blockId: progression.id, measureIds: [bar.id] }),
    () =>
      progression &&
      bar &&
      step('moveProgressionMeasure', moveProgressionMeasure, {
        blockId: progression.id,
        measureId: bar.id,
        index: r.int(progression.measures.length),
      }),
    () =>
      progression &&
      bar &&
      step('setProgressionMeasure', setProgressionMeasure, {
        blockId: progression.id,
        measureId: bar.id,
        label: r.pick(['A', null]) ?? null,
        repeatStart: r.int(2) === 0,
        repeatEnd: r.int(2) ? { times: 2 + r.int(3) } : null,
      }),
    () =>
      progression &&
      step('setProgressionTime', setProgressionTime, {
        blockId: progression.id,
        beats: 2 + r.int(5),
        beatType: r.pick([4, 8] as const) ?? 4,
      }),
  ];
  return r.pick(kinds)?.();
}

const STARTS: Record<string, () => MusicDocument> = {
  'example 01': () => loadExample('01-documento-misto.mwr'),
  'example 02': () => loadExample('02-voce-e-pianoforte.mwr'),
  empty: () => emptyDocument(),
};

describe('random command sequences', () => {
  it(`${String(SEQUENCES)} sequences of ${String(LENGTH)} commands keep the document valid and fully undoable`, () => {
    const applied = new Map<string, number>();
    // The property is synchronous, so assert runs to the end before returning.
    void fc.assert(
      fc.property(
        fc.constantFrom(...Object.keys(STARTS)),
        fc.array(fc.integer(), { minLength: LENGTH, maxLength: LENGTH }),
        (start, seeds) => {
          const original = STARTS[start]?.() ?? emptyDocument();
          const before = serializeDocument(original);
          const ctx = { ids: createIdGenerator(original) };
          let doc = original;
          let history = emptyHistory();
          seeds.forEach((seed, i) => {
            const s = generate(doc, new Random(seed));
            if (!s) return;
            const text = JSON.stringify(doc);
            // `run` throws if a command breaks a model rule.
            const result = run(doc, s.command, s.args as never, ctx);
            if (!result.ok) {
              expect(JSON.stringify(doc), `${s.name} refused but changed the document`).toBe(text);
              return;
            }
            applied.set(s.name, (applied.get(s.name) ?? 0) + 1);
            doc = result.value.doc;
            history = record(history, result.value, seed % 4 === 0 ? `gesture-${String(i >> 2)}` : undefined);
          });
          const after = serializeDocument(doc);
          let back = { history, doc };
          for (let u = undo(back.history, back.doc); u; u = undo(back.history, back.doc)) back = u;
          expect(serializeDocument(back.doc)).toBe(before);
          let forth = back;
          for (let f = redo(forth.history, forth.doc); f; f = redo(forth.history, forth.doc)) forth = f;
          expect(serializeDocument(forth.doc)).toBe(after);
        },
      ),
      { numRuns: SEQUENCES, seed: 20261220 },
    );
    // Every kind of command must have succeeded at least once, or the test proves little.
    expect([...applied.keys()].sort()).toEqual(
      [
        'addBlock',
        'addChordAnchor',
        'addDiagram',
        'addNote',
        'addPart',
        'addSpan',
        'addVoice',
        'clearMeasures',
        'createTuplet',
        'deleteEvent',
        'duplicateBlock',
        'editLyricsText',
        'editShape',
        'insertProgressionMeasures',
        'moveDiagram',
        'moveProgressionMeasure',
        'removeDiagram',
        'removeProgressionMeasures',
        'setDiagram',
        'setEventChord',
        'setProgressionChords',
        'setProgressionMeasure',
        'setProgressionTime',
        'insertEvent',
        'insertMeasures',
        'mergeLyricsLines',
        'moveBlock',
        'pasteEvents',
        'pasteMeasures',
        'removeBlock',
        'removeMeasures',
        'removeNote',
        'removePart',
        'removeSpan',
        'removeTuplet',
        'removeVoice',
        'setDuration',
        'setEventProperties',
        'setKey',
        'setMeta',
        'setNoteProperties',
        'setPickup',
        'setPitch',
        'setStringFret',
        'setTimeSignature',
        'splitLyricsLine',
        'replaceLyricsRange',
        'splitLyricsSection',
        'setLyricsSectionLabel',
        'mergeLyricsSection',
        'moveLyricsSection',
        'setLyricsChord',
        'moveChordAnchor',
        'removeChordsInRange',
      ].sort(),
    );
  }, 600_000);
});
