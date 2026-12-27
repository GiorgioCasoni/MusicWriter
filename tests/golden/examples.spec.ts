import { expect, test } from '@playwright/test';
import { launchApp } from '../support/app';

// Text widths differ by a few tenths of a millimetre between the font rasterisers of the systems, and the
// descriptions were approved on Windows: in CI they are compared on Windows only (tests § 6.2).
test.skip(!!process.env['CI'] && process.platform !== 'win32', 'goldens approved on Windows');
import { EXAMPLES, type Example, exampleText, openText } from '../support/documents';

/**
 * Goldens (tests § 6.2): a text description of every page, the same on every platform, and an
 * image of every page at 150 dpi. Images depend on the rasteriser: they are kept per platform and
 * compared only where they were approved, on my Windows PC, never in CI.
 */
const compareImages = !process.env['CI'];

async function checkPages(text: string, name: string): Promise<void> {
  const { page, close } = await launchApp({ theme: 'light', language: 'en' });
  try {
    await openText(page, text, `${name}.mwr`);
    const description = await page.evaluate(() => window.__musicWriterTest.describe());
    // In no golden do two chords over a line of lyrics overlap (LYR-6).
    const rows = await page.evaluate(() => window.__musicWriterTest.songRows());
    for (const row of rows) {
      const chords = [...row.chords].sort((a, b) => a.x - b.x);
      chords.slice(1).forEach((chord, i) => {
        const before = chords[i];
        expect(before && before.x + before.w, `${name}: chords over line ${row.lineId}`).toBeLessThanOrEqual(chord.x);
      });
    }
    expect(`${JSON.stringify(description, null, 1)}\n`).toMatchSnapshot(`${name}.json`);
    if (!compareImages) return;
    const pages = (description as unknown[]).length;
    for (let number = 1; number <= pages; number += 1) {
      const png = await page.evaluate((n) => window.__musicWriterTest.png(n, 150, true), number);
      expect(png, `page ${number}`).toBeDefined();
      expect(Buffer.from(png ?? '', 'base64')).toMatchSnapshot(`${name}-p${number}-${process.platform}.png`);
    }
  } finally {
    await close();
  }
}

for (const example of EXAMPLES) {
  test(`DOC-4: ${example} is laid out as approved`, async () => {
    await checkPages(await exampleText(example), example);
  });
}

test('DOC-4: an A5 landscape page with wide margins', async () => {
  const source: Example = '02-voce-e-pianoforte';
  const doc = JSON.parse(await exampleText(source)) as { page: Record<string, unknown> };
  doc.page = {
    ...doc.page,
    size: 'A5',
    orientation: 'landscape',
    marginsMm: { top: 20, right: 25, bottom: 20, left: 25 },
  };
  await checkPages(JSON.stringify(doc), '02-a5-landscape');
});

test('TAB-1: a six-string guitar in standard tuning', async () => {
  interface Note {
    string?: number;
  }
  const doc = JSON.parse(await exampleText('01-documento-misto')) as {
    instruments: { name: string; fretted?: { tuning: number[] } }[];
  };
  const guitar = doc.instruments[0];
  if (!guitar?.fretted) throw new Error('example 01 has no fretted instrument');
  guitar.name = 'Chitarra';
  guitar.fretted.tuning = [64, 59, 55, 50, 45, 40];
  // Notes on the seventh string leave their chords; every chord keeps at least one note.
  const drop = (value: unknown): void => {
    if (Array.isArray(value)) value.forEach(drop);
    else if (value && typeof value === 'object') {
      const record = value as Record<string, unknown>;
      const notes = record['notes'];
      if (Array.isArray(notes)) record['notes'] = (notes as Note[]).filter((n) => n.string !== 7);
      Object.values(record).forEach(drop);
    }
  };
  drop(doc);
  await checkPages(JSON.stringify(doc), '01-six-strings');
});

test('TAB-8, TAB-9: every technique, with staff and tablature, tablature only, and with the rhythm', async () => {
  const doc = JSON.parse(await exampleText('01-documento-misto')) as Record<string, unknown>;
  const STEPS = ['C', 'C', 'D', 'D', 'E', 'F', 'F', 'G', 'G', 'A', 'A', 'B'] as const;
  const TUNING = [64, 59, 55, 50, 45, 40];
  /** A note on a string and fret of a six-string guitar, written an octave above the sound. */
  const note = (id: string, string: number, fret: number, extra: Record<string, unknown> = {}) => {
    const midi = (TUNING[string - 1] ?? 40) + fret + 12;
    const step = STEPS[midi % 12] ?? 'C';
    const alter = [1, 3, 6, 8, 10].includes(midi % 12) ? 1 : 0;
    return { id, pitch: { step, alter, octave: Math.floor(midi / 12) - 1 }, string, fret, ...extra };
  };
  const event = (id: string, base: number, notes: unknown[]) => ({
    id,
    type: 'notes',
    duration: { base, dots: 0 },
    notes,
  });
  const block = (p: string, view: string, showTabRhythm: boolean) => ({
    id: `${p}b`,
    type: 'score',
    measures: [
      { id: `${p}m1`, time: { beats: 4, beatType: 4 }, key: { fifths: 0, mode: 'major' } },
      { id: `${p}m2`, rightBarline: 'final' },
    ],
    parts: [
      {
        id: `${p}p`,
        instrumentId: 'g',
        name: 'Chitarra',
        shortName: 'Ch.',
        view,
        showTabRhythm,
        visible: true,
        rows: [{ id: `${p}r`, clef: 'treble8vb' }],
        measures: [
          [
            event(`${p}e1`, 8, [note(`${p}n1`, 3, 5)]),
            event(`${p}e2`, 8, [note(`${p}n2`, 3, 7)]),
            event(`${p}e3`, 8, [note(`${p}n3`, 3, 5)]),
            event(`${p}e4`, 8, [note(`${p}n4`, 3, 7)]),
            event(`${p}e5`, 8, [note(`${p}n5`, 3, 9)]),
            event(`${p}e6`, 8, [note(`${p}n6`, 2, 8, { bend: { kind: 'bend', quarterTones: 4 } })]),
            event(`${p}e7`, 8, [note(`${p}n7`, 2, 8, { bend: { kind: 'bendRelease', quarterTones: 2 } })]),
            event(`${p}e8`, 8, [note(`${p}n8`, 2, 10, { bend: { kind: 'preBend', quarterTones: 4 } })]),
          ],
          [
            event(`${p}e9`, 4, [note(`${p}n9`, 6, 0)]),
            event(`${p}e10`, 4, [note(`${p}n10`, 6, 0, { dead: true })]),
            event(`${p}e11`, 4, [note(`${p}n11`, 1, 12, { harmonic: 'natural', vibrato: true })]),
            event(`${p}e12`, 4, [
              note(`${p}n12`, 3, 2, { ghost: true }),
              note(`${p}n13`, 2, 5, { harmonic: 'artificial' }),
            ]),
          ],
        ].map((events) => ({ rows: [{ voices: [{ events, tuplets: [] }], clefChanges: [] }] })),
      },
    ],
    groups: [],
    spans: [
      {
        id: `${p}s1`,
        kind: 'hammerPull',
        fromEventId: `${p}e1`,
        toEventId: `${p}e2`,
        fromNoteId: `${p}n1`,
        toNoteId: `${p}n2`,
        side: 'auto',
      },
      {
        id: `${p}s2`,
        kind: 'hammerPull',
        fromEventId: `${p}e2`,
        toEventId: `${p}e3`,
        fromNoteId: `${p}n2`,
        toNoteId: `${p}n3`,
        side: 'auto',
      },
      {
        id: `${p}s3`,
        kind: 'slide',
        fromEventId: `${p}e4`,
        toEventId: `${p}e5`,
        fromNoteId: `${p}n4`,
        toNoteId: `${p}n5`,
        side: 'auto',
      },
      { id: `${p}s4`, kind: 'palmMute', fromEventId: `${p}e9`, toEventId: `${p}e10`, side: 'auto' },
      { id: `${p}s5`, kind: 'letRing', fromEventId: `${p}e11`, toEventId: `${p}e12`, side: 'auto' },
    ],
    showMeasureNumbers: true,
    showConcertPitch: false,
  });
  doc['instruments'] = [
    {
      id: 'g',
      name: 'Chitarra',
      shortName: 'Ch.',
      kind: 'fretted',
      midiProgram: 25,
      writtenToSounding: { semitones: -12, steps: -7 },
      fretted: { tuning: TUNING, frets: 24, capo: 0 },
    },
  ];
  doc['shapes'] = [];
  doc['meta'] = { title: 'Tecniche', subtitle: '', composer: '', lyricist: '', arranger: '', copyright: '' };
  doc['blocks'] = [block('a', 'staff+tab', false), block('b', 'tab', false), block('c', 'tab', true)];
  await checkPages(JSON.stringify(doc), '04-techniques');
});

test('CHD-3, CHD-4, CHD-8: chord diagrams in the three sizes, both orientations, every kind of instrument', async () => {
  const doc = JSON.parse(await exampleText('01-documento-misto')) as {
    meta: Record<string, unknown>;
    shapes: unknown[];
    blocks: { type: string }[];
  };
  const fretted = (
    id: string,
    symbol: string,
    tuning: number[],
    frets: (number | 'x')[],
    fingers: (1 | 2 | 3 | 4 | 'T' | null)[] | undefined,
    barres: { fret: number; firstString: number; lastString: number }[],
    firstFret: number,
    visibleFrets: number,
  ) => ({
    id,
    kind: 'fretted',
    symbol,
    tuning,
    frets,
    ...(fingers ? { fingers } : {}),
    barres,
    firstFret,
    visibleFrets,
  });
  const guitar = [64, 59, 55, 50, 45, 40];
  const pitch = (step: string, alter: number, octave: number) => ({ step, alter, octave });
  doc.shapes = [
    fretted('am7', 'Am7', guitar, [0, 1, 0, 2, 0, 'x'], [null, 1, null, 2, null, null], [], 1, 4),
    fretted(
      'f',
      'F',
      guitar,
      [1, 1, 2, 3, 3, 1],
      [1, 1, 2, 4, 3, 1],
      [{ fret: 1, firstString: 1, lastString: 6 }],
      1,
      4,
    ),
    // First fret 7: the number beside the grid, no nut.
    fretted(
      'd7th',
      'D/A',
      guitar,
      [10, 10, 11, 12, 'x', 'x'],
      [1, 1, 2, 3, null, null],
      [{ fret: 10, firstString: 1, lastString: 2 }],
      7,
      6,
    ),
    fretted('uke', 'C', [69, 64, 60, 67], [3, 0, 0, 0], [3, null, null, null], [], 1, 4),
    fretted(
      'seven',
      'Bm7',
      [64, 59, 55, 50, 45, 40, 35],
      [2, 3, 2, 4, 2, 'x', 'x'],
      undefined,
      [{ fret: 2, firstString: 1, lastString: 5 }],
      1,
      5,
    ),
    fretted(
      'ten',
      'G',
      [64, 59, 55, 50, 45, 40, 35, 30, 26, 23],
      [3, 3, 4, 5, 5, 3, 'x', 'x', 'x', 'x'],
      undefined,
      [],
      1,
      5,
    ),
    {
      id: 'k1',
      kind: 'keyboard',
      symbol: 'C',
      notes: [pitch('C', 0, 4), pitch('E', 0, 4), pitch('G', 0, 4)],
      firstOctave: 4,
      octaves: 1,
    },
    {
      id: 'k2',
      kind: 'keyboard',
      symbol: 'Ebmaj9',
      notes: [pitch('E', -1, 3), pitch('B', -1, 3), pitch('D', 0, 4), pitch('F', 0, 4), pitch('G', 0, 4)],
      firstOctave: 3,
      octaves: 2,
    },
  ];
  const ids = ['am7', 'f', 'd7th', 'uke', 'seven', 'ten', 'k1', 'k2'];
  const block = (n: number, size: string, orientation: string, perRow: number, showFingers: boolean) => ({
    id: `d${String(n)}`,
    type: 'diagrams',
    perRow,
    size,
    orientation,
    showFingers,
    items: ids.map((shapeId, i) => ({
      id: `d${String(n)}i${String(i)}`,
      shapeId,
      ...(i === 0 ? { caption: 'Open' } : {}),
    })),
  });
  doc.meta = { ...doc.meta, title: 'Chord diagrams', subtitle: 'small, medium, large' };
  doc.blocks = [
    block(1, 'small', 'vertical', 8, true),
    block(2, 'medium', 'vertical', 4, true),
    block(3, 'large', 'vertical', 4, false),
    block(4, 'medium', 'horizontal', 4, true),
  ];
  await checkPages(JSON.stringify(doc), '05-diagrams');
});

test('LYR-5…9: songs with close chords, long lines, chords past the end, sections, two columns, diagrams', async () => {
  const doc = JSON.parse(await exampleText('01-documento-misto')) as Record<string, unknown> & {
    meta: Record<string, unknown>;
  };
  let n = 0;
  const line = (text: string, chords: [number, string, (string | undefined)?][] = []) => ({
    id: `l${String((n += 1))}`,
    text,
    chords: chords.map(([at, symbol, shapeId]) => ({
      id: `c${String((n += 1))}`,
      at,
      symbol,
      ...(shapeId ? { shapeId } : {}),
    })),
  });
  const section = (label: string, lines: ReturnType<typeof line>[]) => ({ id: `s${String((n += 1))}`, label, lines });
  const verse = [
    // LYR-6: chords on neighbouring letters widen the word, with a hyphen drawn in the gap.
    line('Camminavo piano piano', [
      [0, 'Am7', 'am7'],
      [1, 'Cmaj7', 'kc'],
      [2, 'C#m', 'csm'],
      [11, 'G7'],
    ]),
    // LYR-8: a line longer than the page breaks between words, its chords with it.
    line(
      'e il vento mi parlava di città lontane, di treni che non partono mai e di stazioni vuote sotto la pioggia di novembre',
      [
        [5, 'Am7', 'am7'],
        [60, 'Cmaj7', 'kc'],
        [104, 'C#m', 'csm'],
      ],
    ),
    // LYR-5: chords past the end of the text, accents and an emoji.
    line('perché è già sera 🌙', [
      [0, 'G7'],
      [24, 'Am7', 'am7'],
      [28, 'Cmaj7', 'kc'],
    ]),
  ];
  const song = (id: string, columns: number, showDiagrams: boolean, sections: ReturnType<typeof section>[]) => ({
    id,
    type: 'lyrics',
    columns,
    showDiagrams,
    sections,
  });
  doc.meta = { ...doc.meta, title: 'Songs', subtitle: 'lyrics and chords' };
  doc.blocks = [
    song('one', 1, true, [
      section('Strofa', verse),
      // LYR-5: an instrumental on an empty line.
      section('Strumentale', [
        line('', [
          [0, 'Am7', 'am7'],
          [4, 'G7'],
          [8, 'Cmaj7', 'kc'],
        ]),
      ]),
      section('', [line('Una sezione senza etichetta')]),
    ]),
    // LYR-8: two columns, the last page balanced.
    song(
      'two',
      2,
      false,
      ['Strofa 1', 'Ritornello', 'Strofa 2', 'Bridge', 'Ritornello', 'Finale'].map((label, i) =>
        section(
          label,
          Array.from({ length: 4 }, (_, j) =>
            line(`Riga ${String(j + 1)} della sezione ${String(i + 1)}, abbastanza lunga da andare a capo`, [
              [0, j % 2 ? 'G7' : 'Am7', j % 2 ? undefined : 'am7'],
              [10, 'C#m', 'csm'],
            ]),
          ),
        ),
      ),
    ),
  ];
  await checkPages(JSON.stringify(doc), '06-song');
});
