/**
 * Test files free of rights, written in alphaTex and saved with alphaTab's Guitar Pro 7
 * exporter; the `.gpx` holds the same score in the Guitar Pro 6 container. Only alphaTab's importer and
 * exporter are used, never its rendering. `scripts/make-guitar-pro-fixtures.ts` writes them to
 * `tests/fixtures/guitar-pro/`. Self-contained, so that Node can run the script without a bundler.
 */
import * as alphaTab from '@coderline/alphatab/core';

/**
 * Everything GPI-2 lists: two tracks (guitar with capo, 7-string guitar in drop A), tunings, notes,
 * rests, a triplet, two voices, ties, the techniques of TAB-8, tempo, key, repeats with two endings,
 * a chord with its diagram, words and dynamics.
 */
export const COMPLETE_TEX = String.raw`
\title "Prova completa"
\subtitle "File di prova di Music Writer"
\music "Music Writer"
\tempo (96)
\track ("Chitarra" "Chit.")
\staff {score tabs}
\tuning (E4 B3 G3 D3 A2 E2)
\capo (2)
\lyrics "Can-to la pro-va"
\chord ("Am" 0 1 2 2 0 x)
\ks (G)
\ts (4 4)
\ro (0.1 1.2 2.3 2.4).4{ch "Am" dy mp} 3.3{h}.8{tu 3} 5.3{h}.8{tu 3} 7.3.8{tu 3} 5.2{sl}.4 7.2.4 |
\ae (1) \rc (2) 0.6{pm}.4 0.6{pm}.4 3.5{x}.4 5.4{g}.4 |
\ae (2) 7.3{b (0 4)}.2 7.3{b (0 4 0)}.4 12.1{nh}.4 |
\tempo (120) \ks (D) 5.1{v}.4 -.1.4 5.2{ah}.4 0.1{lr}.4 |
5.3{b (4 4)}.2 r.2 |
0.6.4{dy ff} 2.5.4 2.4.4{cre} 2.3.4{cre} |
2.3.2{dec dy p} 2.3.2{dec}
\voice
r.1 | r.1 | r.1 | r.1 | r.1 | 7.1.2 5.1.2 | r.1
\track ("Sette corde" "7c.")
\staff {tabs}
\tuning (E4 B3 G3 D3 A2 E2 A1)
0.7.1 | 0.7.2 r.2 | 3.7.1 | 5.6.4 7.6.4 5.6.2 | r.1 | 0.7.1 | 0.7.1
\track ("Batteria")
\instrument percussion
\articulation defaults
(KickHit HiHatClosed).4 SnareHit.4 (KickHit HiHatClosed).4 SnareHit.4 | r.1 | r.1 | r.1 | r.1 | r.1 | KickHit.1
`;

/** Things the document cannot hold, one or more per measure, for the report (GPI-3). */
export const SIMPLIFICATIONS_TEX = String.raw`
\title "Semplificazioni"
\tempo (100)
\track ("Chitarra")
\staff {score tabs}
\tuning (E4 B3 G3 D3 A2 E2)
5.3.4{tt} 5.3.4{s} 5.3.4{tb (0 -4 0)} 5.3{tr 7 16}.4 |
5.3{lf 1}.4 5.3{sib}.4 5.3{sou}.4 5.3{ph}.4 |
5.3{b (0 16)}.4 5.3.4{tempo 140} 5.3.4{f ot 8va} 5.3{b (4 4 0)}.4 |
5.3.128 5.3.128 5.3.128 5.3.128 r.32 r.16 r.8 r.4 r.2
\track ("Batteria")
\instrument percussion
\articulation defaults
CowbellMediumHit.4 PedalHiHatHit.4 SnareHit.2 | r.1 | r.1 | r.1
`;

export function gpFromAlphaTex(tex: string): Uint8Array {
  const settings = new alphaTab.Settings();
  const importer = new alphaTab.importer.AlphaTexImporter();
  importer.initFromString(tex, settings);
  const score = importer.readScore();
  return new alphaTab.exporter.Gp7Exporter().export(score, settings);
}

const view = (bytes: Uint8Array): DataView => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

/** The bytes of one file of a zip archive (stored or deflated). */
async function unzip(bytes: Uint8Array, name: string): Promise<Uint8Array> {
  const data = view(bytes);
  let offset = 0;
  while (offset + 30 <= bytes.length && data.getUint32(offset, true) === 0x04034b50) {
    const method = data.getUint16(offset + 8, true);
    const size = data.getUint32(offset + 18, true);
    const nameLength = data.getUint16(offset + 26, true);
    const extra = data.getUint16(offset + 28, true);
    const fileName = new TextDecoder().decode(bytes.subarray(offset + 30, offset + 30 + nameLength));
    const start = offset + 30 + nameLength + extra;
    const content = bytes.subarray(start, start + size);
    if (fileName === name) {
      if (method === 0) return content.slice();
      const stream = new Blob([content.slice()]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      return new Uint8Array(await new Response(stream).arrayBuffer());
    }
    offset = start + size;
  }
  throw new Error(`${name} is not in the archive`);
}

/** The score of a Guitar Pro 7 file in an uncompressed Guitar Pro 6 container (BCFS). */
export async function gpxFromGp(gp: Uint8Array): Promise<Uint8Array> {
  const gpif = await unzip(gp, 'Content/score.gpif');
  const SECTOR = 4096;
  const dataSectors = Math.ceil(gpif.length / SECTOR);
  // Sector 0 is unused, sector 1 is the file entry, the data follows.
  const body = new Uint8Array(SECTOR * (2 + dataSectors));
  const entry = view(body);
  entry.setInt32(SECTOR, 2, true);
  body.set(new TextEncoder().encode('score.gpif'), SECTOR + 4);
  entry.setInt32(SECTOR + 140, gpif.length, true);
  for (let i = 0; i < dataSectors; i++) entry.setInt32(SECTOR + 148 + 4 * i, 2 + i, true);
  body.set(gpif, SECTOR * 2);
  const file = new Uint8Array(4 + body.length);
  file.set(new TextEncoder().encode('BCFS'), 0);
  file.set(body, 4);
  return file;
}
