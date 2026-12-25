/** Tracks of a Guitar Pro file to parts and instruments (GPI-2: tracks, tunings, capo). */
import { model } from '@coderline/alphatab/core';
import { CATALOG, DRUM_MAP, instrumentDefinition } from '../../core/instruments/catalog';
import type { Clef, Instrument, Part } from '../../core/model/schema';
import type { ImportTexts } from '../issues';
import type { Ids, IssueLog } from './collect';

export interface PartPlan {
  track: model.Track;
  /** One staff per row of the part. */
  staves: model.Staff[];
  instrument: Instrument;
  part: Part;
  /** Unique name of the part in the report. */
  label: string;
}

/** The fewest frets a fretted instrument gets: the frets of an electric guitar. */
const DEFAULT_FRETS = 24;
const MAX_FRETS = 36;
const MAX_CAPO = 12;

/** Steps of an interval of `semitones`, as the usual spelling of transposing instruments has it. */
export function semitoneSteps(semitones: number): number {
  const STEPS = [0, 1, 1, 2, 2, 3, 3, 4, 5, 5, 6, 6];
  const octaves = Math.floor(Math.abs(semitones) / 12);
  const rest = STEPS[Math.abs(semitones) % 12] ?? 0;
  const steps = octaves * 7 + rest;
  return semitones < 0 ? -steps : steps;
}

const isStringed = (staff: model.Staff): boolean => !staff.isPercussion && staff.tuning.length > 0;

/** The clef of a staff in a measure, the first one unless given. */
export function clefOf(staff: model.Staff, fretted: boolean, bar: model.Bar | undefined = staff.bars[0]): Clef {
  if (staff.isPercussion) return 'percussion';
  switch (bar?.clef) {
    case model.Clef.Neutral:
      return fretted ? 'treble8vb' : 'percussion';
    case model.Clef.C3:
      return 'alto';
    case model.Clef.C4:
      return 'tenor';
    case model.Clef.F4:
      return 'bass';
    default:
      // A guitar written an octave above its sound shows the 8 under the treble clef, as in the catalog.
      return bar?.clefOttava === model.Ottavia._8vb || (fretted && staff.displayTranspositionPitch === -12)
        ? 'treble8vb'
        : 'treble';
  }
}

function highestFret(staff: model.Staff): number {
  let highest = 0;
  for (const bar of staff.bars)
    for (const voice of bar.voices)
      for (const beat of voice.beats) for (const note of beat.notes) highest = Math.max(highest, note.fret);
  return highest;
}

const clampInt = (value: number, low: number, high: number): number =>
  Math.min(high, Math.max(low, Math.round(Number.isFinite(value) ? value : low)));

export function planParts(score: model.Score, ids: Ids, log: IssueLog, texts: ImportTexts): PartPlan[] {
  const names = score.tracks.map(
    (track, i) => track.name.trim() || texts.untitledTrack.replace('{{n}}', String(i + 1)),
  );
  const plans: PartPlan[] = [];
  score.tracks.forEach((track, i) => {
    const name = names[i] ?? '';
    const label = names.indexOf(name) === i ? name : `${name} (${String(i + 1)})`;
    const first = track.staves[0];
    if (!first) {
      log.add('trackEmpty', label);
      return;
    }
    const plan = first.isPercussion
      ? percussionPlan(track, first, name, ids)
      : isStringed(first)
        ? frettedPlan(track, first, name, label, ids, log)
        : pitchedPlan(track, name, label, ids, log);
    if (!plan) return;
    if (plan.staves.length < track.staves.length) log.add('trackStaves', label);
    plans.push({ ...plan, label });
  });
  return plans;
}

type Plan = Omit<PartPlan, 'label'>;

function partFor(track: model.Track, instrument: Instrument, ids: Ids, rows: Clef[], view: Part['view']): Part {
  return {
    id: ids.next('p'),
    instrumentId: instrument.id,
    name: instrument.name,
    shortName: instrument.shortName,
    view,
    showTabRhythm: view === 'tab',
    visible: true,
    rows: rows.map((clef) => ({ id: ids.next('r'), clef })),
    measures: [],
  };
}

function percussionPlan(track: model.Track, staff: model.Staff, name: string, ids: Ids): Plan {
  const instrument: Instrument = {
    id: ids.next('i'),
    ...instrumentDefinition(CATALOG.drums, { name, shortName: track.shortName.trim() }),
  };
  instrument.percussionMap = DRUM_MAP.map((e) => ({ ...e, position: { ...e.position } }));
  return { track, staves: [staff], instrument, part: partFor(track, instrument, ids, ['percussion'], 'staff') };
}

function frettedPlan(
  track: model.Track,
  staff: model.Staff,
  name: string,
  label: string,
  ids: Ids,
  log: IssueLog,
): Plan | undefined {
  const tuning = staff.tuning.map((midi) => clampInt(midi, 0, 127));
  if (tuning.length < 3 || tuning.length > 10) {
    log.add('trackStrings', label);
    return undefined;
  }
  let capo = clampInt(staff.capo, 0, 99);
  if (capo > MAX_CAPO) {
    log.add('fretRange', label);
    capo = MAX_CAPO;
  }
  const frets = Math.min(MAX_FRETS, Math.max(DEFAULT_FRETS, highestFret(staff) + capo));
  const semitones = clampInt(staff.displayTranspositionPitch, -48, 48);
  const instrument: Instrument = {
    id: ids.next('i'),
    name,
    shortName: track.shortName.trim(),
    kind: 'fretted',
    midiProgram: clampInt(track.playbackInfo.program, 0, 127),
    writtenToSounding: { semitones, steps: semitoneSteps(semitones) },
    fretted: { tuning, frets, capo },
  };
  const view: Part['view'] =
    staff.showTablature && !staff.showStandardNotation ? 'tab' : staff.showTablature ? 'staff+tab' : 'staff';
  return { track, staves: [staff], instrument, part: partFor(track, instrument, ids, [clefOf(staff, true)], view) };
}

function pitchedPlan(track: model.Track, name: string, label: string, ids: Ids, log: IssueLog): Plan {
  // At most three staves per part (piano and organ); stringed or drum staves do not mix in.
  const staves = track.staves.filter((s) => !s.isPercussion && !isStringed(s)).slice(0, 3);
  if (staves.length === 0) log.add('trackStaves', label);
  const first = staves[0] ?? track.staves[0];
  const semitones = clampInt(first?.displayTranspositionPitch ?? 0, -48, 48);
  const program = clampInt(track.playbackInfo.program, 0, 127);
  const instrument: Instrument = {
    id: ids.next('i'),
    name,
    shortName: track.shortName.trim(),
    // General MIDI programs 0–7 are the pianos.
    kind: program <= 7 ? 'keyboard' : 'pitched',
    midiProgram: program,
    writtenToSounding: { semitones, steps: semitoneSteps(semitones) },
  };
  const used = staves.length > 0 ? staves : first ? [first] : [];
  const rows = used.map((s) => clefOf(s, false));
  return { track, staves: used, instrument, part: partFor(track, instrument, ids, rows, 'staff') };
}
