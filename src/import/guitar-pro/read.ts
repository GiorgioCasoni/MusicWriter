/**
 * Reading a Guitar Pro file with alphaTab's importers (GPI-1, GPI-4). Only the importers: never its
 * rendering. The `core` entry is used because the default one, loaded in a worker,
 * turns the worker into an alphaTab rendering worker.
 *
 * alphaTab also reads MusicXML, Capella and alphaTex, which are outside the specification (§ 1.12):
 * a file is accepted only if it starts like a Guitar Pro file and a Guitar Pro importer read it.
 */
import * as alphaTab from '@coderline/alphatab/core';
import type { GuitarProFormat, ImportFailureCode } from '../issues';

type Score = InstanceType<typeof alphaTab.model.Score>;

export type ReadResult =
  { ok: true; score: Score; format: GuitarProFormat } | { ok: false; failure: ImportFailureCode; detail?: string };

const ascii = (bytes: Uint8Array, from: number, length: number): string =>
  String.fromCharCode(...bytes.subarray(from, from + length));

/** The format a file claims to be, from its first bytes; undefined if it is not Guitar Pro. */
export function sniffFormat(bytes: Uint8Array): GuitarProFormat | undefined {
  // Guitar Pro 3 to 5: a length byte, then "FICHIER GUITAR PRO v3.00" (or v4.06, v5.10…).
  const length = bytes[0] ?? 0;
  const version = ascii(bytes, 1, Math.min(length, 30));
  const match = /^FICHIER GUITARE? PRO v([345])\./.exec(version);
  if (match) return `gp${match[1] ?? ''}` as GuitarProFormat;
  // Guitar Pro 6: its own file system, compressed (BCFZ) or not (BCFS).
  const head = ascii(bytes, 0, 4);
  if (head === 'BCFZ' || head === 'BCFS') return 'gpx';
  // Guitar Pro 7 and 8: a zip archive holding Content/score.gpif. Names are stored uncompressed.
  if (head === 'PK\u0003\u0004' && containsAscii(bytes, 'Content/score.gpif')) return 'gp';
  return undefined;
}

function containsAscii(bytes: Uint8Array, text: string): boolean {
  const codes = Array.from(text, (c) => c.charCodeAt(0));
  const first = codes[0];
  outer: for (
    let i = bytes.indexOf(first ?? 0);
    i >= 0 && i <= bytes.length - codes.length;
    i = bytes.indexOf(first ?? 0, i + 1)
  ) {
    for (let j = 1; j < codes.length; j++) if (bytes[i + j] !== codes[j]) continue outer;
    return true;
  }
  return false;
}

const IMPORTER_OF: Record<GuitarProFormat, string> = {
  gp3: 'Guitar Pro 3-5',
  gp4: 'Guitar Pro 3-5',
  gp5: 'Guitar Pro 3-5',
  gpx: 'Guitar Pro 6',
  gp: 'Guitar Pro 7-8',
};

/** Captures which importer read the file: alphaTab says so only in its log. */
class ImporterWitness {
  used: string | undefined;
  debug(category: string, msg: string): void {
    const match = /^Score imported using (.+)$/.exec(msg);
    if (category === 'ScoreLoader' && match) this.used = match[1];
  }
  warning(): void {}
  info(): void {}
  error(): void {}
}

export function readGuitarPro(bytes: Uint8Array): ReadResult {
  const format = sniffFormat(bytes);
  if (!format) return { ok: false, failure: 'notGuitarPro' };
  const settings = new alphaTab.Settings();
  const witness = new ImporterWitness();
  const previous = { log: alphaTab.Logger.log, level: alphaTab.Logger.logLevel };
  alphaTab.Logger.log = witness;
  alphaTab.Logger.logLevel = alphaTab.LogLevel.Debug;
  try {
    const score = alphaTab.importer.ScoreLoader.loadScoreFromBytes(bytes, settings);
    if (witness.used !== IMPORTER_OF[format]) return { ok: false, failure: 'notGuitarPro' };
    return { ok: true, score, format };
  } catch (error) {
    // The file starts like a Guitar Pro file: whatever stops the reading is damage.
    return { ok: false, failure: 'damaged', detail: String(error) };
  } finally {
    alphaTab.Logger.log = previous.log;
    alphaTab.Logger.logLevel = previous.level;
  }
}
