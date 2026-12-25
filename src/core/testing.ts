/** Test support for src/core: documents, command runner, compact voice notation. Not shipped. */
import mixedExample from '../../examples/01-documento-misto.mwr?raw';
import voiceAndPiano from '../../examples/02-voce-e-pianoforte.mwr?raw';
import type { Command, CommandContext } from './commands/run';
import { run } from './commands/run';
import { parseDocument } from './file/document-file';
import { createIdGenerator } from './ids';
import type { Reason } from './result';
import { FORMAT_VERSION, type Instrument, type MusicDocument, type ScoreBlock, type Voice } from './model/schema';

export const EXAMPLES: Record<string, string> = {
  '01-documento-misto.mwr': mixedExample,
  '02-voce-e-pianoforte.mwr': voiceAndPiano,
};

export function loadExample(name: keyof typeof EXAMPLES): MusicDocument {
  const text = EXAMPLES[name];
  if (text === undefined) throw new Error(`No example ${name}`);
  const result = parseDocument(text);
  if (!result.ok) throw new Error(`Example ${name}: ${JSON.stringify(result.failure)}`);
  return result.doc;
}

export const GUITAR: Instrument = {
  id: 'gtr',
  name: 'Guitar',
  shortName: 'Gtr.',
  kind: 'fretted',
  midiProgram: 25,
  writtenToSounding: { semitones: -12, steps: -7 },
  fretted: { tuning: [64, 59, 55, 50, 45, 40], frets: 24, capo: 0 },
};

export const PIANO: Instrument = {
  id: 'pno',
  name: 'Piano',
  shortName: 'Pno.',
  kind: 'keyboard',
  midiProgram: 0,
  writtenToSounding: { semitones: 0, steps: 0 },
};

export const DRUMS: Instrument = {
  id: 'drm',
  name: 'Drums',
  shortName: 'Dr.',
  kind: 'percussion',
  midiProgram: 0,
  writtenToSounding: { semitones: 0, steps: 0 },
  percussionMap: [
    { key: 'snare', name: 'Snare', position: { step: 'C', alter: 0, octave: 5 }, head: 'normal', midi: 38 },
    { key: 'kick', name: 'Kick', position: { step: 'F', alter: 0, octave: 4 }, head: 'normal', midi: 36 },
  ],
};

const rest = (id: string) => ({
  id,
  type: 'rest' as const,
  duration: { base: 1 as const, dots: 0 },
  notes: [],
  fullMeasureRest: true,
});

/**
 * A score block 'S' in 4/4, C major, two measures 'm1', 'm2', with a piano part 'P' (rows 'rt'
 * treble, 'rb' bass) and a guitar part 'G' (row 'rg', staff+tab), all empty; then a lyrics block.
 */
export function emptyDocument(fifths = 0): MusicDocument {
  const measures = ['m1', 'm2'];
  const score: ScoreBlock = {
    id: 'S',
    type: 'score',
    measures: [{ id: 'm1', time: { beats: 4, beatType: 4 }, key: { fifths, mode: 'major' } }, { id: 'm2' }],
    parts: [
      {
        id: 'P',
        instrumentId: 'pno',
        name: 'Piano',
        shortName: 'Pno.',
        view: 'staff',
        showTabRhythm: false,
        visible: true,
        rows: [
          { id: 'rt', clef: 'treble' },
          { id: 'rb', clef: 'bass' },
        ],
        measures: measures.map((m) => ({
          rows: ['t', 'b'].map((r) => ({ voices: [{ events: [rest(`${m}${r}`)], tuplets: [] }], clefChanges: [] })),
        })),
      },
      {
        id: 'G',
        instrumentId: 'gtr',
        name: 'Guitar',
        shortName: 'Gtr.',
        view: 'staff+tab',
        showTabRhythm: false,
        visible: true,
        rows: [{ id: 'rg', clef: 'treble8vb' }],
        measures: measures.map((m) => ({
          rows: [{ voices: [{ events: [rest(`${m}g`)], tuplets: [] }], clefChanges: [] }],
        })),
      },
    ],
    groups: [],
    spans: [],
    showMeasureNumbers: false,
    showConcertPitch: false,
  };
  return {
    formatVersion: FORMAT_VERSION,
    id: 'doc',
    meta: { title: '', subtitle: '', composer: '', lyricist: '', arranger: '', copyright: '' },
    page: {
      size: 'A4',
      orientation: 'portrait',
      marginsMm: { top: 15, right: 15, bottom: 15, left: 15 },
      staffSizeMm: 7,
      textSizePt: 11,
      showPageNumbers: true,
    },
    instruments: [structuredClone(PIANO), structuredClone(GUITAR), structuredClone(DRUMS)],
    shapes: [],
    blocks: [
      score,
      {
        id: 'L',
        type: 'lyrics',
        columns: 1,
        sections: [
          {
            id: 'sec',
            label: '',
            lines: [{ id: 'line', text: 'Il vento', chords: [{ id: 'cD', at: 3, symbol: 'D' }] }],
          },
        ],
        showDiagrams: false,
      },
    ],
  };
}

/** A runner bound to one document: `apply` expects success, `attempt` returns the reason. */
export class Session {
  readonly ctx: CommandContext;
  constructor(public doc: MusicDocument) {
    this.ctx = { ids: createIdGenerator(doc) };
  }
  apply<A>(command: Command<A>, args: A): MusicDocument {
    const result = run(this.doc, command, args, this.ctx);
    if (!result.ok) throw new Error(`Refused: ${JSON.stringify(result.reason)}`);
    this.doc = result.value.doc;
    return this.doc;
  }
  attempt<A>(command: Command<A>, args: A): Reason | undefined {
    const result = run(this.doc, command, args, this.ctx);
    if (result.ok) {
      this.doc = result.value.doc;
      return undefined;
    }
    return result.reason;
  }
  score(id = 'S'): ScoreBlock {
    const block = this.doc.blocks.find((b) => b.id === id);
    if (block?.type !== 'score') throw new Error(`No score ${id}`);
    return block;
  }
  voice(partId: string, measure: number, row = 0, voice = 0): Voice {
    const v = this.score().parts.find((p) => p.id === partId)?.measures[measure]?.rows[row]?.voices[voice];
    if (!v) throw new Error('No such voice');
    return v;
  }
}

/**
 * A voice as text: `4` quarter, `8.` dotted eighth, `r2` half rest, `s4` space, `R` whole-measure
 * rest, `~` a tie to the next event, `[3:2 8 8 8]` a tuplet.
 */
export function notation(voice: Voice): string {
  const parts: string[] = [];
  for (let i = 0; i < voice.events.length; i++) {
    const tuplet = voice.tuplets.find((t) => t.firstEventId === voice.events[i]?.id);
    const sign = (index: number): string => {
      const e = voice.events[index];
      if (!e) return '?';
      if (e.fullMeasureRest) return 'R';
      const value = `${String(e.duration.base)}${'.'.repeat(e.duration.dots)}`;
      const tie = e.notes.some((n) => n.tieToNext) ? '~' : '';
      return e.type === 'notes' ? value + tie : `${e.type === 'rest' ? 'r' : 's'}${value}`;
    };
    if (tuplet) {
      const inner = Array.from({ length: tuplet.eventCount }, (_, k) => sign(i + k)).join(' ');
      parts.push(`[${String(tuplet.actual)}:${String(tuplet.normal)} ${inner}]`);
      i += tuplet.eventCount - 1;
    } else parts.push(sign(i));
  }
  return parts.join(' ');
}
