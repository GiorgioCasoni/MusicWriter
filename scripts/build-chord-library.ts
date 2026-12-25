// Builds the chord library of the app from @tombatossals/chords-db (engine § 5.5). Run by hand, with
// `node scripts/build-chord-library.ts`; the result is versioned in resources/chords/.
//   1. converts to our conventions: string 1 is the highest, absolute frets (data model § 4.1);
//   2. reads every suffix with the table of src/core/theory/chord-symbols.ts;
//   3. drops positions with foreign notes, without a required note, with a wrong bass, or whose
//      notes disagree with the MIDI list of the source, and suffixes not in the table;
//   4. writes a report of what was dropped;
//   5. sorts: positions with open strings near the nut first, then by first fret.
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { chordClasses, chordFromParts, libraryKey } from '../src/core/theory/chord-symbols.ts';

const SOURCE = '@tombatossals/chords-db';
const require = createRequire(import.meta.url);
const version = (JSON.parse(readFileSync(require.resolve(`${SOURCE}/package.json`), 'utf8')) as { version: string })
  .version;

interface SourcePosition {
  frets: number[];
  fingers: number[];
  baseFret: number;
  barres: number[];
  midi?: number[];
}
interface SourceFile {
  tunings: { standard: string[] };
  chords: Record<string, { key: string; suffix: string; positions: SourcePosition[] }[]>;
}

type Fret = number | 'x';
export interface LibraryPosition {
  frets: Fret[];
  fingers: (1 | 2 | 3 | 4 | null)[];
  barres: { fret: number; firstString: number; lastString: number }[];
  firstFret: number;
}
export interface LibraryFile {
  source: string;
  /** Open strings, string 1 first (MIDI). */
  tuning: number[];
  /** By library key: root pitch class, suffix and, for slash chords, the bass pitch class. */
  positions: Record<string, LibraryPosition[]>;
}

const NOTE = /^([A-G])(#|b)?(-?\d)$/;
const SEMITONES: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
function midiOf(name: string): number {
  const m = NOTE.exec(name);
  if (!m?.[1] || !m[3]) throw new Error(`bad note ${name}`);
  const alter = m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0;
  return (Number(m[3]) + 1) * 12 + (SEMITONES[m[1]] ?? 0) + alter;
}

/** The source writes the key as "Csharp" and the suffix as "major", "minor", "/E", "m/B". */
function partsOf(key: string, suffix: string): [string, string] {
  const root = key.replace('sharp', '#');
  return [root, suffix === 'major' ? '' : suffix === 'minor' ? 'm' : suffix];
}

interface Report {
  suffixes: Map<string, number>;
  dropped: { symbol: string; frets: string; reason: string }[];
}

function convert(file: SourceFile, report: Report): LibraryFile {
  // Source arrays go from the lowest string to the highest: reverse them.
  const tuning = file.tunings.standard.map(midiOf).reverse();
  const positions: Record<string, LibraryPosition[]> = {};
  for (const entries of Object.values(file.chords)) {
    for (const entry of entries) {
      const [root, suffix] = partsOf(entry.key, entry.suffix);
      const symbol = root + suffix;
      const chord = chordFromParts(root, suffix);
      if (!chord) {
        report.suffixes.set(entry.suffix, (report.suffixes.get(entry.suffix) ?? 0) + entry.positions.length);
        continue;
      }
      const { required, allowed } = chordClasses(chord);
      const bass = chord.bass ? (chord.bass.alter + (SEMITONES[chord.bass.step] ?? 0) + 12) % 12 : undefined;
      const kept: LibraryPosition[] = [];
      for (const position of entry.positions) {
        const absolute = (f: number): Fret => (f < 0 ? 'x' : f === 0 ? 0 : f + position.baseFret - 1);
        const frets = [...position.frets].reverse().map(absolute);
        const sounding = frets.flatMap((f, i) => (f === 'x' ? [] : [(tuning[i] ?? 0) + f]));
        const drop = (reason: string): void => {
          report.dropped.push({ symbol, frets: position.frets.join(' ') + ` @${String(position.baseFret)}`, reason });
        };
        const lowToHigh = frets
          .map((f, i) => (f === 'x' ? undefined : (tuning[i] ?? 0) + f))
          .reverse()
          .filter((m): m is number => m !== undefined);
        if (position.midi && position.midi.join() !== lowToHigh.join()) {
          drop(`notes ${lowToHigh.join(' ')} differ from the source ${position.midi.join(' ')}`);
          continue;
        }
        const classes = new Set(sounding.map((m) => m % 12));
        const foreign = [...classes].filter((c) => !allowed.has(c));
        const missing = [...required].filter((c) => !classes.has(c));
        if (foreign.length > 0) {
          drop(`foreign notes (pitch classes ${foreign.join(', ')})`);
          continue;
        }
        if (missing.length > 0) {
          drop(`missing notes (pitch classes ${missing.join(', ')})`);
          continue;
        }
        if (bass !== undefined && Math.min(...sounding) % 12 !== bass) {
          drop('the lowest note is not the bass');
          continue;
        }
        const barres = position.barres.flatMap((relative) => {
          const fret = relative + position.baseFret - 1;
          const strings = frets.flatMap((f, i) => (f === fret ? [i + 1] : []));
          if (strings.length < 2) return [];
          return [{ fret, firstString: Math.min(...strings), lastString: Math.max(...strings) }];
        });
        const fingers = [...position.fingers].reverse().map((f) => (f >= 1 && f <= 4 ? (f as 1 | 2 | 3 | 4) : null));
        kept.push({ frets, fingers, barres, firstFret: position.baseFret });
      }
      const near = (p: LibraryPosition): number => (p.firstFret === 1 && p.frets.includes(0) ? 0 : 1);
      kept.sort((a, b) => near(a) - near(b) || a.firstFret - b.firstFret);
      const key = libraryKey(chord);
      positions[key] = [...(positions[key] ?? []), ...kept];
    }
  }
  return { source: `${SOURCE} ${version} (MIT)`, tuning, positions };
}

const lines: string[] = [
  '# Chord library: report',
  '',
  `Generated by \`scripts/build-chord-library.ts\` from \`${SOURCE}\` ${version}. Do not edit by hand.`,
  '',
];
for (const instrument of ['guitar', 'ukulele']) {
  const file = JSON.parse(readFileSync(require.resolve(`${SOURCE}/lib/${instrument}.json`), 'utf8')) as SourceFile;
  const report: Report = { suffixes: new Map(), dropped: [] };
  const library = convert(file, report);
  const total = Object.values(file.chords)
    .flat()
    .reduce((n, e) => n + e.positions.length, 0);
  const kept = Object.values(library.positions).reduce((n, list) => n + list.length, 0);
  writeFileSync(`resources/chords/${instrument}.json`, `${JSON.stringify(library)}\n`);
  lines.push(`## ${instrument}`, '', `${String(total)} positions in the source, ${String(kept)} kept.`, '');
  if (report.suffixes.size > 0) {
    lines.push('Suffixes not in the table, dropped entirely:', '');
    for (const [suffix, n] of report.suffixes) lines.push(`- \`${suffix}\`: ${String(n)} positions`);
    lines.push('');
  }
  lines.push(`Positions dropped (${String(report.dropped.length)}):`, '');
  for (const d of report.dropped) lines.push(`- \`${d.symbol}\` \`${d.frets}\`: ${d.reason}`);
  lines.push('');
}
writeFileSync('resources/chords/report.md', lines.join('\n'));
// The data ship with the app: their MIT licence goes with them.
writeFileSync('resources/chords/LICENSE-chords-db', readFileSync(require.resolve(`${SOURCE}/LICENSE`), 'utf8'));
console.log(lines.filter((l) => l.includes('positions in the source')).join('\n'));
