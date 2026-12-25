import { describe, expect, it } from 'vitest';
import type { Fraction, MeasureInfo, MusicDocument, MusicEvent, Note, Pitch, ScoreBlock } from '../model/schema';
import { add, compare, sum, ZERO } from '../model/time';
import { emptyDocument, loadExample } from '../testing';
import { countIn, DYNAMIC_LEVELS, perform, type Performance, positionOf, startingAt, writtenSound } from './perform';
import { playOrder } from './repeats';
import { lastAtOrBefore, secondsAt } from './tempo';

const f = (n: number, d: number): Fraction => [n, d];
const text = (x: Fraction): string => (x[1] === 1 ? String(x[0]) : `${String(x[0])}/${String(x[1])}`);

/** Each sound as `part event midi velocity start length`: easy to write by hand and to read in a diff. */
const listed = (p: Performance): string[] =>
  p.notes.map(
    (n) => `${n.partId} ${n.eventId} ${String(n.midi)} ${String(n.velocity)} ${text(n.start)} ${text(n.length)}`,
  );

const sorted = (lines: string[]): string[] =>
  lines
    .map((line) => {
      const [, , midi, , start] = line.split(' ');
      const [n, d] = (start ?? '0').split('/').map(Number);
      return { line, start: f(n ?? 0, d ?? 1), midi: Number(midi) };
    })
    .sort((a, b) => compare(a.start, b.start) || a.midi - b.midi)
    .map((x) => x.line);

function mustPerform(doc: MusicDocument, blockId: string): Performance {
  const p = perform(doc, blockId);
  if (!p) throw new Error('not a score');
  return p;
}

describe('the two examples, against lists written by hand', () => {
  it('PLY-3: example 01, guitar a seventh string, an octave below the written notes, ♩ = 96', () => {
    const doc = loadExample('01-documento-misto.mwr');
    const p = mustPerform(doc, 'b31');
    // Written E5 on the guitar sounds E4 (64): open string 1. Everything at the default mf (80).
    // The bend, the vibrato and the slide move the pitch while a note sounds: the list keeps the start.
    expect(listed(p)).toEqual(
      sorted([
        'p34 e37 64 80 0 1/4',
        'p34 e5 60 80 1/4 1/8',
        'p34 e6 62 80 3/8 1/8',
        'p34 e7 60 80 1/2 1/8',
        'p34 e8 62 80 5/8 1/8',
        'p34 e39 57 80 3/4 1/4',
        // Under palm mute (PLY-6): half as long, three quarters as loud.
        'p34 e11 35 60 1 1/8',
        'p34 e11 42 60 1 1/8',
        'p34 e14 38 60 5/4 1/8',
        'p34 e14 45 60 5/4 1/8',
        'p34 e41 74 80 3/2 1/4',
        // e43 is a dead note: no pitch, no sound.
      ]),
    );
    expect(p.tempos).toEqual([{ at: ZERO, beat: { base: 4, dots: 0 }, bpm: 96 }]);
    expect(p.end).toEqual(f(2, 1));
    expect(secondsAt(p.tempos, p.end)).toBeCloseTo(5, 9);
  });

  it('PLY-3: example 02, repeat with two endings, triplet, tie, dynamics, crescendo and fermata', () => {
    const doc = loadExample('02-voce-e-pianoforte.mwr');
    const p = mustPerform(doc, 'b81');
    // Measures: pickup, A1 A2 [1. A3] :|, A1 A2, [2. final]; the first ending is not played the second time.
    expect(p.measures.map((m) => [m.measureIndex, m.pass, text(m.start), text(m.length)])).toEqual([
      [0, 1, '0', '1/4'],
      [1, 1, '1/4', '3/4'],
      [2, 1, '1', '3/4'],
      [3, 1, '7/4', '3/4'],
      [1, 2, '5/2', '3/4'],
      [2, 2, '13/4', '3/4'],
      // The fermata of the last chord adds half its length: 3/4 + 3/8.
      [4, 2, '4', '9/8'],
    ]);
    const p_ = DYNAMIC_LEVELS.p;
    const mf = DYNAMIC_LEVELS.mf;
    expect(listed(p)).toEqual(
      sorted([
        // Voice (no dynamics: mf).
        `pv e60 67 ${String(mf)} 0 1/4`,
        `pv e62 72 ${String(mf)} 1/4 1/2`,
        `pv e88 74 ${String(mf)} 3/4 1/4`,
        `pv e58 67 ${String(mf)} 1 1/12`,
        `pv e90 69 ${String(mf)} 13/12 1/12`,
        `pv e92 71 ${String(mf)} 7/6 1/12`,
        `pv e66 76 ${String(mf)} 5/4 1/2`,
        // D5 tied: one sound of a half plus a quarter.
        `pv e68 74 ${String(mf)} 7/4 3/4`,
        `pv e62 72 ${String(mf)} 5/2 1/2`,
        `pv e88 74 ${String(mf)} 3 1/4`,
        `pv e58 67 ${String(mf)} 13/4 1/12`,
        `pv e90 69 ${String(mf)} 10/3 1/12`,
        `pv e92 71 ${String(mf)} 41/12 1/12`,
        `pv e66 76 ${String(mf)} 7/2 1/2`,
        `pv e64 72 ${String(mf)} 4 9/8`,
        // Piano: p, a crescendo to mf.
        `pp e72 64 ${String(p_)} 1/4 1/4`,
        `pp e72 67 ${String(p_)} 1/4 1/4`,
        `pp e78 48 ${String(p_)} 1/4 3/4`,
        `pp e75 65 ${String(mf)} 1/2 1/2`,
        `pp e75 69 ${String(mf)} 1/2 1/2`,
        `pp e99 67 ${String(mf)} 1 3/4`,
        `pp e101 64 ${String(mf)} 1 1/4`,
        `pp e105 43 ${String(mf)} 1 1/4`,
        `pp e103 62 ${String(mf)} 5/4 1/2`,
        `pp e107 50 ${String(mf)} 5/4 1/4`,
        `pp e109 59 ${String(mf)} 3/2 1/4`,
        `pp e111 65 ${String(mf)} 7/4 3/4`,
        `pp e111 71 ${String(mf)} 7/4 3/4`,
        `pp e114 43 ${String(mf)} 7/4 3/4`,
        // Second time: the p comes back at A1.
        `pp e72 64 ${String(p_)} 5/2 1/4`,
        `pp e72 67 ${String(p_)} 5/2 1/4`,
        `pp e78 48 ${String(p_)} 5/2 3/4`,
        `pp e75 65 ${String(mf)} 11/4 1/2`,
        `pp e75 69 ${String(mf)} 11/4 1/2`,
        `pp e99 67 ${String(mf)} 13/4 3/4`,
        `pp e101 64 ${String(mf)} 13/4 1/4`,
        `pp e105 43 ${String(mf)} 13/4 1/4`,
        `pp e103 62 ${String(mf)} 7/2 1/2`,
        `pp e107 50 ${String(mf)} 7/2 1/4`,
        `pp e109 59 ${String(mf)} 15/4 1/4`,
        `pp e116 64 ${String(mf)} 4 9/8`,
        `pp e116 67 ${String(mf)} 4 9/8`,
        `pp e116 72 ${String(mf)} 4 9/8`,
        `pp e120 36 ${String(mf)} 4 9/8`,
        `pp e120 48 ${String(mf)} 4 9/8`,
      ]),
    );
    expect(p.end).toEqual(f(41, 8));
    expect(p.tempos).toEqual([{ at: ZERO, beat: { base: 4, dots: 0 }, bpm: 84 }]);
    // The cursor stops on every onset of any part, in playing order.
    expect(p.steps.map((s) => text(s.at))).toEqual(
      ['0', '1/4', '1/2', '3/4', '1', '13/12', '7/6', '5/4', '3/2', '7/4', '9/4', '5/2', '11/4', '3', '13/4'].concat([
        '10/3',
        '41/12',
        '7/2',
        '15/4',
        '4',
      ]),
    );
    expect(p.steps.find((s) => s.at[0] === 1 && s.at[1] === 1)?.eventIds.sort()).toEqual(
      ['e101', 'e105', 'e58', 'e99'].sort(),
    );
  });
});

describe('playing order (PLY-3)', () => {
  const m = (extra: Partial<MeasureInfo> = {}): MeasureInfo => ({ id: 'x', ...extra });
  const order = (measures: MeasureInfo[]) =>
    playOrder(measures).map((p) => `${String(p.measureIndex)}.${String(p.pass)}`);

  it('without repeats every measure plays once', () => {
    expect(order([m(), m(), m()])).toEqual(['0.1', '1.1', '2.1']);
  });
  it('a repeat with no start goes back to the beginning; three times means three passes', () => {
    expect(order([m(), m({ repeatEnd: { times: 3 } }), m()])).toEqual([
      '0.1',
      '1.1',
      '0.2',
      '1.2',
      '0.3',
      '1.3',
      '2.1',
    ]);
  });
  it('two repeats in a row: the second goes back only to its own start', () => {
    expect(
      order([m({ repeatStart: true }), m({ repeatEnd: { times: 2 } }), m(), m({ repeatEnd: { times: 2 } })]),
    ).toEqual(['0.1', '1.1', '0.2', '1.2', '2.1', '3.1', '2.2', '3.2']);
  });
  it('endings 1-2 and 3 over three passes, the first ending two measures long', () => {
    expect(
      order([
        m({ repeatStart: true }),
        m({ volta: [1, 2] }),
        m({ volta: [1, 2], repeatEnd: { times: 3 } }),
        m({ volta: [3] }),
        m(),
      ]),
    ).toEqual(['0.1', '1.1', '2.1', '0.2', '1.2', '2.2', '0.3', '3.3', '4.1']);
  });
  it('a later section with its own endings counts its passes from one', () => {
    expect(
      order([
        m({ volta: [1], repeatEnd: { times: 2 } }),
        m({ volta: [2] }),
        m({ repeatStart: true }),
        m({ volta: [1], repeatEnd: { times: 2 } }),
        m({ volta: [2] }),
      ]),
    ).toEqual(['0.1', '1.2', '2.1', '3.1', '2.2', '4.2']);
  });
});

describe('navigation marks (PLY-6)', () => {
  const m = (extra: Partial<MeasureInfo> = {}): MeasureInfo => ({ id: 'x', ...extra });
  const order = (measures: MeasureInfo[]) =>
    playOrder(measures).map((p) => `${String(p.measureIndex)}.${String(p.pass)}`);

  it('PLY-6: D.C. al Fine plays from the start to the Fine', () => {
    expect(order([m(), m({ navigation: ['fine'] }), m(), m({ navigation: ['daCapoAlFine'] })])).toEqual([
      '0.1',
      '1.1',
      '2.1',
      '3.1',
      '0.1',
      '1.1',
    ]);
  });
  it('PLY-6: D.S. al Coda goes back to the segno, then from «al Coda» to the coda', () => {
    expect(
      order([
        m(),
        m({ navigation: ['segno'] }),
        m({ navigation: ['toCoda'] }),
        m({ navigation: ['dalSegnoAlCoda'] }),
        m({ navigation: ['coda'] }),
        m(),
      ]),
    ).toEqual(['0.1', '1.1', '2.1', '3.1', '1.1', '2.1', '4.1', '5.1']);
  });
  it('PLY-6: after the jump repeats are not taken again and only the last ending plays', () => {
    expect(
      order([
        m({ repeatStart: true }),
        m({ volta: [1], repeatEnd: { times: 2 } }),
        m({ volta: [2] }),
        m({ navigation: ['daCapo'] }),
      ]),
    ).toEqual(['0.1', '1.1', '0.2', '2.2', '3.1', '0.1', '2.2', '3.1']);
  });
  it('PLY-6: a D.S. without a segno is ignored; a plain D.C. stops at a Fine if there is one', () => {
    expect(order([m(), m({ navigation: ['dalSegno'] }), m()])).toEqual(['0.1', '1.1', '2.1']);
    expect(order([m({ navigation: ['fine'] }), m({ navigation: ['daCapo'] })])).toEqual(['0.1', '1.1', '0.1']);
  });
});

// ------------------------------------------------------------------ single cases on a small score

const quarter = { base: 4, dots: 0 } as const;
const C4: Pitch = { step: 'C', alter: 0, octave: 4 };
const up = (p: Pitch, semitones: number): Pitch => ({ ...p, octave: p.octave + Math.floor(semitones / 12) });
let counter = 0;
const note = (pitch: Pitch, extra: Partial<Note> = {}): Note => ({ id: `n${String(++counter)}`, pitch, ...extra });
const ev = (id: string, notes: Note[], extra: Partial<MusicEvent> = {}): MusicEvent => ({
  id,
  type: notes.length ? 'notes' : 'rest',
  duration: quarter,
  notes,
  ...extra,
});

/** The empty test score with the piano's upper row of measure `m` replaced. */
function withPiano(events: MusicEvent[][], change?: (block: ScoreBlock, doc: MusicDocument) => void): MusicDocument {
  const doc = emptyDocument();
  const block = doc.blocks[0] as ScoreBlock;
  events.forEach((list, m) => {
    const row = block.parts[0]?.measures[m]?.rows[0];
    if (row) row.voices = [{ events: list, tuplets: [] }];
  });
  change?.(block, doc);
  return doc;
}
const fourQuarters = (prefix: string, pitch = C4): MusicEvent[] =>
  [0, 1, 2, 3].map((i) => ev(`${prefix}${String(i)}`, [note(pitch)]));
const pianoNotes = (doc: MusicDocument) => mustPerform(doc, 'S').notes.filter((n) => n.partId === 'P');

describe('PLY-3: single cases', () => {
  it('a triplet inside a repeat lasts two eighths each pass', () => {
    const doc = withPiano(
      [
        [
          ev('a', [note(C4)], { duration: { base: 8, dots: 0 } }),
          ev('b', [note(C4)], { duration: { base: 8, dots: 0 } }),
          ev('c', [note(C4)], { duration: { base: 8, dots: 0 } }),
          ev('d', [note(C4)], { duration: { base: 2, dots: 1 } }),
        ],
      ],
      (block) => {
        const voice = block.parts[0]?.measures[0]?.rows[0]?.voices[0];
        voice?.tuplets.push({ id: 't', firstEventId: 'a', eventCount: 3, actual: 3, normal: 2 });
        if (block.measures[0]) block.measures[0].repeatEnd = { times: 2 };
      },
    );
    const starts = pianoNotes(doc).map((n) => text(n.start));
    expect(starts).toEqual(['0', '1/12', '1/6', '1/4', '1', '13/12', '7/6', '5/4']);
  });

  it('a tie across a repeat sign joins the sounds of the playing order', () => {
    const doc = withPiano([
      [ev('a', [note(C4)], { duration: { base: 1, dots: 0 } })],
      [ev('b', [note(C4)], { duration: { base: 1, dots: 0 } })],
    ]);
    const first = doc.blocks[0] as ScoreBlock;
    const a = first.parts[0]?.measures[0]?.rows[0]?.voices[0]?.events[0]?.notes[0];
    if (a) a.tieToNext = true;
    if (first.measures[1]) first.measures[1].repeatStart = true;
    expect(pianoNotes(doc).map((n) => `${n.eventId} ${text(n.start)} ${text(n.length)}`)).toEqual(['a 0 2']);
  });

  it('a tie to a different pitch is no tie: both sound', () => {
    const doc = withPiano([
      [ev('a', [note(C4, { tieToNext: true })]), ev('b', [note({ ...C4, step: 'D' })]), ...fourQuarters('x').slice(2)],
    ]);
    expect(
      pianoNotes(doc)
        .slice(0, 2)
        .map((n) => text(n.length)),
    ).toEqual(['1/4', '1/4']);
  });

  it('transposing instruments and the capo: what sounds is the sounding pitch', () => {
    const doc = withPiano([fourQuarters('p')], (block, d) => {
      const clarinet = d.instruments.find((i) => i.id === 'pno');
      if (clarinet) clarinet.writtenToSounding = { semitones: -2, steps: -1 };
      const guitar = d.instruments.find((i) => i.id === 'gtr');
      if (guitar?.fretted) guitar.fretted.capo = 3;
      const row = block.parts[1]?.measures[0]?.rows[0];
      // Capo 3, string 2 fret 1: B3 + 3 + 1 = D#4 (63) sounding, written D#5.
      if (row)
        row.voices = [
          {
            events: [
              ev('g', [note({ step: 'D', alter: 1, octave: 5 }, { string: 2, fret: 1 })], {
                duration: { base: 1, dots: 0 },
              }),
            ],
            tuplets: [],
          },
        ];
    });
    const notes = mustPerform(doc, 'S').notes;
    expect(notes.find((n) => n.partId === 'P')?.midi).toBe(58);
    expect(notes.find((n) => n.partId === 'G')?.midi).toBe(63);
  });

  it('percussion sounds come from the map of the instrument; dead notes have no pitch and are silent', () => {
    const doc = withPiano([fourQuarters('p')], (block) => {
      const part = block.parts[0];
      if (part) part.instrumentId = 'drm';
      const voice = part?.measures[0]?.rows[0]?.voices[0];
      voice?.events.forEach((e, i) => {
        const n = e.notes[0];
        if (n) n.percussionKey = i % 2 ? 'snare' : 'kick';
      });
      const g = block.parts[1]?.measures[0]?.rows[0];
      if (g)
        g.voices = [
          {
            events: [ev('g', [note(C4, { string: 2, fret: 1, dead: true })], { duration: { base: 1, dots: 0 } })],
            tuplets: [],
          },
        ];
    });
    const notes = mustPerform(doc, 'S').notes;
    expect(notes.filter((n) => n.partId === 'P').map((n) => n.midi)).toEqual([36, 38, 36, 38]);
    expect(notes.filter((n) => n.partId === 'G')).toEqual([]);
  });

  it('dynamics: a mark holds until the next; sfz is for one note; fp is f then p', () => {
    const events = fourQuarters('d');
    if (events[0]) events[0].dynamic = 'pp';
    if (events[1]) events[1].dynamic = 'sfz';
    if (events[2]) events[2].dynamic = 'fp';
    const v = pianoNotes(withPiano([events, fourQuarters('e')])).map((n) => n.velocity);
    const L = DYNAMIC_LEVELS;
    expect(v).toEqual([L.pp, L.ff, L.f, L.p, L.p, L.p, L.p, L.p]);
  });

  it('a crescendo with no mark at its end rises one step, and the new level holds', () => {
    const events = fourQuarters('c');
    if (events[0]) events[0].dynamic = 'p';
    const doc = withPiano([events, fourQuarters('e')], (block) => {
      block.spans.push({ id: 'h', kind: 'crescendo', fromEventId: 'c0', toEventId: 'c3', side: 'below' });
    });
    const L = DYNAMIC_LEVELS;
    const step = (L.mp - L.p) / 3;
    expect(pianoNotes(doc).map((n) => n.velocity)).toEqual([
      L.p,
      Math.round(L.p + step),
      Math.round(L.p + 2 * step),
      L.mp,
      L.mp,
      L.mp,
      L.mp,
      L.mp,
    ]);
  });

  it('a diminuendo to a mark reaches the mark', () => {
    const events = fourQuarters('c');
    if (events[0]) events[0].dynamic = 'f';
    if (events[3]) events[3].dynamic = 'p';
    const doc = withPiano([events], (block) => {
      block.spans.push({ id: 'h', kind: 'diminuendo', fromEventId: 'c0', toEventId: 'c2', side: 'below' });
    });
    const L = DYNAMIC_LEVELS;
    expect(pianoNotes(doc).map((n) => n.velocity)).toEqual([L.f, Math.round(L.f - (L.f - L.p) / 2), L.p, L.p]);
  });

  it('staccato halves, staccatissimo quarters; grace notes take a thirty-second from their note', () => {
    const events = fourQuarters('s');
    if (events[0]) events[0].articulations = ['staccato'];
    if (events[1]) events[1].articulations = ['staccatissimo'];
    if (events[2]) events[2].grace = { slash: true, notes: [{ pitch: up(C4, 12) }] };
    expect(pianoNotes(withPiano([events])).map((n) => `${String(n.midi)} ${text(n.start)} ${text(n.length)}`)).toEqual([
      '60 0 1/8',
      '60 1/4 1/16',
      '72 1/2 1/32',
      '60 17/32 7/32',
      '60 3/4 1/4',
    ]);
  });

  it('an ottava line raises what is written under it', () => {
    const doc = withPiano([fourQuarters('o')], (block) => {
      block.spans.push({ id: 'o', kind: 'ottavaUp', fromEventId: 'o1', toEventId: 'o2', side: 'above' });
    });
    expect(pianoNotes(doc).map((n) => n.midi)).toEqual([60, 72, 72, 60]);
  });

  it('a fermata holds every part, and the music after it waits', () => {
    const events = fourQuarters('f');
    if (events[1]) events[1].articulations = ['fermata'];
    const doc = withPiano([events], (block) => {
      const bass = block.parts[0]?.measures[0]?.rows[1];
      if (bass)
        bass.voices = [{ events: [ev('b', [note(up(C4, -12))], { duration: { base: 1, dots: 0 } })], tuplets: [] }];
    });
    const p = mustPerform(doc, 'S');
    expect(
      p.notes.filter((n) => n.partId === 'P').map((n) => `${n.eventId} ${text(n.start)} ${text(n.length)}`),
    ).toEqual(['b 0 9/8', 'f0 0 1/4', 'f1 1/4 3/8', 'f2 5/8 1/4', 'f3 7/8 1/4']);
    expect(p.end).toEqual(f(17, 8));
  });

  it('a tempo change takes effect at its measure; a text alone changes nothing', () => {
    const doc = withPiano([fourQuarters('a'), fourQuarters('b')], (block) => {
      if (block.measures[0]) block.measures[0].tempo = { metronome: { beat: { base: 2, dots: 0 }, bpm: 30 } };
      if (block.measures[1]) block.measures[1].tempo = { text: 'Presto' };
    });
    const p = mustPerform(doc, 'S');
    expect(p.tempos).toEqual([{ at: ZERO, beat: { base: 2, dots: 0 }, bpm: 30 }]);
    expect(secondsAt(p.tempos, p.end)).toBeCloseTo(8, 9);
    const faster = withPiano([fourQuarters('a'), fourQuarters('b')], (block) => {
      if (block.measures[1]) block.measures[1].tempo = { metronome: { beat: { base: 4, dots: 1 }, bpm: 80 } };
    });
    const q = mustPerform(faster, 'S');
    // ♩ = 120 (no mark) for one measure: 2 s; then ♩. = 80, so a quarter lasts 0.5 s: 2 s more.
    expect(secondsAt(q.tempos, f(1, 1))).toBeCloseTo(2, 9);
    expect(secondsAt(q.tempos, q.end)).toBeCloseTo(4, 9);
  });

  it('hidden parts do not play', () => {
    const doc = withPiano([fourQuarters('h')], (block) => {
      const part = block.parts[0];
      if (part) part.visible = false;
    });
    expect(pianoNotes(doc)).toEqual([]);
  });
});

describe('PLY-1 and PLY-5: start, metronome, count-in', () => {
  it('from the selection: the first pass of the measure, moved to zero, with the tempo in force', () => {
    const p = mustPerform(loadExample('02-voce-e-pianoforte.mwr'), 'b81');
    const at = positionOf(p, 2, f(1, 4));
    expect(at).toEqual(f(5, 4));
    const later = startingAt(p, at ?? ZERO);
    expect(later.notes.filter((n) => n.start[0] === 0).map((n) => n.eventId)).toEqual(['e107', 'e103', 'e66']);
    expect(later.notes.every((n) => compare(n.start, ZERO) >= 0)).toBe(true);
    expect(later.tempos).toEqual([{ at: ZERO, beat: { base: 4, dots: 0 }, bpm: 84 }]);
    expect(later.end).toEqual(f(41 - 10, 8));
    expect(later.steps[0]?.at).toEqual(ZERO);
  });

  it('the metronome counts the beats; a pickup counts the last beats of its meter', () => {
    const p = mustPerform(loadExample('02-voce-e-pianoforte.mwr'), 'b81');
    const beats = p.clicks.filter((c) => compare(c.at, f(1, 1)) < 0).map((c) => `${text(c.at)}${c.accent ? '!' : ''}`);
    expect(beats).toEqual(['0', '1/4!', '1/2', '3/4']);
    // 3/4 in compound time counts dotted quarters: 6/8 has two beats.
    const doc = withPiano([fourQuarters('a')], (block) => {
      if (block.measures[0]) block.measures[0].time = { beats: 6, beatType: 8 };
    });
    const six = mustPerform(doc, 'S');
    expect(six.clicks.slice(0, 2).map((c) => text(c.at))).toEqual(['0', '3/8']);
  });

  it('the count-in is one measure of the meter where playing starts', () => {
    const doc = loadExample('02-voce-e-pianoforte.mwr');
    const bar = countIn(doc, 'b81', 0);
    expect(bar.length).toEqual(f(3, 4));
    expect(bar.clicks.map((c) => `${text(c.at)}${c.accent ? '!' : ''}`)).toEqual(['0!', '1/4', '1/2']);
  });
});

describe('the cursor search', () => {
  it('finds the last step at or before a time', () => {
    const items = [{ seconds: 0 }, { seconds: 0.5 }, { seconds: 1 }];
    expect([-0.1, 0, 0.49, 0.5, 2].map((t) => lastAtOrBefore(items, t))).toEqual([-1, 0, 0, 1, 2]);
  });
});

describe('property: every sound lies inside the performance', () => {
  it('in both examples, with every repeat count from 2 to 4', () => {
    for (const times of [2, 3, 4]) {
      const doc = loadExample('02-voce-e-pianoforte.mwr');
      const block = doc.blocks.find((b) => b.type === 'score') as ScoreBlock;
      const end = block.measures.find((m) => m.repeatEnd);
      if (end) end.repeatEnd = { times };
      const p = mustPerform(doc, block.id);
      const played = sum(p.measures.map((m) => m.length));
      expect(p.end).toEqual(played);
      for (const n of p.notes) expect(compare(add(n.start, n.length), p.end)).toBeLessThanOrEqual(0);
    }
  });
});

describe('PLY-6: techniques', () => {
  const D4: Pitch = { step: 'D', alter: 0, octave: 4 };
  it('PLY-6: a bend of a whole tone rises in the first half and holds; a release comes back', () => {
    const doc = withPiano([
      [
        ev('b0', [note(C4, { bend: { kind: 'bend', quarterTones: 4 } })]),
        ev('b1', [note(C4, { bend: { kind: 'bendRelease', quarterTones: 2 } })]),
        ev('b2', [note(C4, { bend: { kind: 'preBend', quarterTones: 1 } })]),
        ev('b3', [note(C4, { vibrato: true })]),
      ],
    ]);
    const [bend, release, pre, vibrato] = pianoNotes(doc);
    expect(bend?.bend).toEqual([
      { at: ZERO, semitones: 0 },
      { at: [1, 2], semitones: 2 },
    ]);
    expect(release?.bend?.map((p) => p.semitones)).toEqual([0, 1, 1, 0]);
    expect(pre?.bend).toEqual([{ at: ZERO, semitones: 0.5 }]);
    expect(vibrato?.vibrato).toBe(true);
    // The written pitch is what starts: the bend moves it while it sounds.
    expect(bend?.midi).toBe(60);
  });

  it('PLY-6: a slide glides, in the second half, to the pitch of the next note', () => {
    const from = note(C4);
    const to = note(D4);
    const doc = withPiano([[ev('s0', [from]), ev('s1', [to]), ev('s2', []), ev('s3', [])]], (block) => {
      block.spans.push({
        id: 'sl',
        kind: 'slide',
        fromEventId: 's0',
        toEventId: 's1',
        fromNoteId: from.id,
        toNoteId: to.id,
        side: 'auto',
      });
    });
    const [first, second] = pianoNotes(doc);
    expect(first?.bend).toEqual([
      { at: [1, 2], semitones: 0 },
      { at: [1, 1], semitones: 2 },
    ]);
    expect(second?.bend).toBeUndefined();
  });

  it('PLY-6: under palm mute the notes are shorter and softer', () => {
    const doc = withPiano([fourQuarters('p')], (block) => {
      block.spans.push({ id: 'pm', kind: 'palmMute', fromEventId: 'p1', toEventId: 'p2', side: 'below' });
    });
    const notes = pianoNotes(doc);
    expect(notes.map((n) => n.length)).toEqual([
      [1, 4],
      [1, 8],
      [1, 8],
      [1, 4],
    ]);
    expect(notes.map((n) => n.velocity)).toEqual([80, 60, 60, 80]);
  });

  it('PLY-6: the cursor steps of a measure played again after a D.C. stay apart', () => {
    const doc = withPiano([fourQuarters('a'), fourQuarters('b')], (block) => {
      const second = block.measures[1];
      if (second) second.navigation = ['daCapo'];
    });
    const p = mustPerform(doc, 'S');
    expect(p.steps.filter((s) => s.measureIndex === 0)).toHaveLength(8);
  });
});

describe('PLY-7: the sound of what was written', () => {
  it('PLY-7: the note added sounds; an unchanged document, or notes in several events, give nothing', () => {
    const before = withPiano([fourQuarters('w')]);
    expect(writtenSound(before, before)).toBeUndefined();
    // The same music made again has new note ids everywhere: four events changed, nothing sounds.
    expect(writtenSound(before, withPiano([fourQuarters('w')]))).toBeUndefined();
    const one = structuredClone(before);
    const event = (one.blocks[0] as ScoreBlock).parts[0]?.measures[0]?.rows[0]?.voices[0]?.events[2];
    event?.notes.push(note({ step: 'G', alter: 0, octave: 4 }));
    expect(writtenSound(before, one)).toMatchObject({ partId: 'P', keys: [67] });
    // A changed pitch sounds too.
    const moved = structuredClone(before);
    const first = (moved.blocks[0] as ScoreBlock).parts[0]?.measures[0]?.rows[0]?.voices[0]?.events[0]?.notes[0];
    if (first) first.pitch = { step: 'D', alter: 0, octave: 4 };
    expect(writtenSound(before, moved)?.keys).toEqual([62]);
  });
});
