/**
 * Small scores for the playback tests, written as document files: one part, one staff, 4/4.
 * `clicks` alternates a short percussion sound and a rest, so that every sound starts after silence.
 */
interface Options {
  measures: number;
  bpm: number;
}

/** `bent`: the held A4 with a pre-bend of a whole tone (PLY-6). */
type Content = 'clicks' | 'rests' | 'held' | 'bent';

const quarter = { base: 4, dots: 0 };
const whole = { base: 1, dots: 0 };

export function playbackScore(content: Content, { measures, bpm }: Options): string {
  let next = 0;
  const id = (prefix: string): string => `${prefix}${String((next += 1))}`;
  const percussion = content === 'clicks';
  const clave = { step: 'C', alter: 0, octave: 5 };
  const a4 = { step: 'A', alter: 0, octave: 4 };
  const events = (): unknown[] => {
    if (content === 'rests') return [{ id: id('e'), type: 'rest', duration: whole, notes: [], fullMeasureRest: true }];
    if (content === 'held')
      return [{ id: id('e'), type: 'notes', duration: whole, notes: [{ id: id('n'), pitch: a4 }] }];
    if (content === 'bent') {
      const bend = { kind: 'preBend', quarterTones: 4 };
      return [{ id: id('e'), type: 'notes', duration: whole, notes: [{ id: id('n'), pitch: a4, bend }] }];
    }
    return [0, 1, 2, 3].map((i) =>
      i % 2 === 0
        ? {
            id: id('e'),
            type: 'notes',
            duration: quarter,
            notes: [{ id: id('n'), pitch: clave, percussionKey: 'clave' }],
          }
        : { id: id('e'), type: 'rest', duration: quarter, notes: [] },
    );
  };
  const instrument = percussion
    ? {
        id: 'perc',
        name: 'Claves',
        shortName: 'Cl.',
        kind: 'percussion',
        midiProgram: 0,
        writtenToSounding: { semitones: 0, steps: 0 },
        percussionMap: [{ key: 'clave', name: 'Claves', position: clave, head: 'normal', midi: 75 }],
      }
    : {
        id: 'flute',
        name: 'Flute',
        shortName: 'Fl.',
        kind: 'pitched',
        midiProgram: 73,
        writtenToSounding: { semitones: 0, steps: 0 },
      };
  const measureIds = Array.from({ length: measures }, () => id('m'));
  const doc = {
    formatVersion: 2,
    id: 'playback-test',
    meta: { title: 'Playback', subtitle: '', composer: '', lyricist: '', arranger: '', copyright: '' },
    page: {
      size: 'A4',
      orientation: 'portrait',
      marginsMm: { top: 15, right: 15, bottom: 15, left: 15 },
      staffSizeMm: 7,
      textSizePt: 11,
      showPageNumbers: true,
    },
    instruments: [instrument],
    shapes: [],
    blocks: [
      {
        id: 'S',
        type: 'score',
        measures: measureIds.map((mid, i) =>
          i === 0
            ? {
                id: mid,
                time: { beats: 4, beatType: 4 },
                key: { fifths: 0, mode: 'major' },
                tempo: { metronome: { beat: quarter, bpm } },
              }
            : { id: mid },
        ),
        parts: [
          {
            id: 'P',
            instrumentId: instrument.id,
            name: instrument.name,
            shortName: instrument.shortName,
            view: 'staff',
            showTabRhythm: false,
            visible: true,
            rows: [{ id: 'r', clef: percussion ? 'percussion' : 'treble' }],
            measures: measureIds.map(() => ({
              rows: [{ voices: [{ events: events(), tuplets: [] }], clefChanges: [] }],
            })),
          },
        ],
        groups: [],
        spans: [],
        showMeasureNumbers: true,
        showConcertPitch: false,
      },
    ],
  };
  return JSON.stringify(doc, null, 2);
}
