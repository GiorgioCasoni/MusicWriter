/** Master bars of a Guitar Pro file to the measures of the score (GPI-2: time, key, tempo, repeats, endings). */
import { model } from '@coderline/alphatab/core';
import type { MeasureInfo } from '../../core/model/schema';
import { fraction } from '../../core/model/time';
import type { Ids, IssueLog } from './collect';

/** alphaTab counts 960 ticks per quarter note. */
export const TICKS_PER_WHOLE = 3840;

type Navigation = NonNullable<MeasureInfo['navigation']>[number];

const NAVIGATION = new Map<model.Direction, Navigation>([
  [model.Direction.TargetFine, 'fine'],
  [model.Direction.TargetSegno, 'segno'],
  [model.Direction.TargetCoda, 'coda'],
  [model.Direction.JumpDaCapo, 'daCapo'],
  [model.Direction.JumpDaCapoAlCoda, 'daCapoAlCoda'],
  [model.Direction.JumpDaCapoAlFine, 'daCapoAlFine'],
  [model.Direction.JumpDalSegno, 'dalSegno'],
  [model.Direction.JumpDalSegnoAlCoda, 'dalSegnoAlCoda'],
  [model.Direction.JumpDalSegnoAlFine, 'dalSegnoAlFine'],
  [model.Direction.JumpDaCoda, 'toCoda'],
]);

const BEAT_TYPES = [1, 2, 4, 8, 16, 32, 64] as const;
type BeatType = (typeof BEAT_TYPES)[number];
const isBeatType = (n: number): n is BeatType => (BEAT_TYPES as readonly number[]).includes(n);

export function convertMeasures(score: model.Score, ids: Ids, log: IssueLog): MeasureInfo[] {
  let time: MeasureInfo['time'];
  let key: MeasureInfo['key'];
  let bpm: number | undefined;
  let tempoText: string | undefined;
  return score.masterBars.map((bar, i) => {
    const info: MeasureInfo = { id: ids.next('m') };
    // Key and bar lines live on the bars of each staff: the first staff's speak for the score.
    const first = score.tracks[0]?.staves[0]?.bars[i];

    const beats = Math.round(bar.timeSignatureNumerator);
    const beatType = Math.round(bar.timeSignatureDenominator);
    let nextTime = time;
    if (beats >= 1 && beats <= 99 && isBeatType(beatType)) {
      nextTime = { beats, beatType };
      if (bar.timeSignatureCommon && beats === 4 && beatType === 4) nextTime.symbol = 'common';
      if (bar.timeSignatureCommon && beats === 2 && beatType === 2) nextTime.symbol = 'cut';
    } else log.add('timeSignature', undefined, i);
    nextTime ??= { beats: 4, beatType: 4 };
    if (!time || JSON.stringify(time) !== JSON.stringify(nextTime)) info.time = nextTime;
    time = nextTime;

    const fifths = Math.round(first?.keySignature ?? 0);
    const nextKey: NonNullable<MeasureInfo['key']> = {
      fifths: fifths >= -7 && fifths <= 7 ? fifths : 0,
      mode: first?.keySignatureType === model.KeySignatureType.Minor ? 'minor' : 'major',
    };
    if (!key || key.fifths !== nextKey.fifths || key.mode !== nextKey.mode) info.key = nextKey;
    key = nextKey;

    if (i === 0 && bar.isAnacrusis) {
      const ticks = Math.round(bar.calculateDuration(true));
      if (ticks > 0 && ticks < (TICKS_PER_WHOLE * nextTime.beats) / nextTime.beatType) {
        const [n, d] = fraction(ticks, TICKS_PER_WHOLE);
        info.actualDuration = [n, d];
      }
    }

    if (bar.isRepeatStart) info.repeatStart = true;
    if (bar.isRepeatEnd) info.repeatEnd = { times: Math.max(2, Math.round(bar.repeatCount)) };
    const endings: number[] = [];
    for (let bit = 0; bit < 31; bit++) if (bar.alternateEndings & (1 << bit)) endings.push(bit + 1);
    if (endings.length > 0) info.volta = endings;
    // The bar line Guitar Pro draws: a double bar, or the final one (at the end, unless a repeat ends there).
    const line = first?.getActualBarLineRight();
    if (line === model.BarLineStyle.LightLight) info.rightBarline = 'double';
    else if (line === model.BarLineStyle.LightHeavy && !bar.isRepeatEnd) info.rightBarline = 'final';

    const mark = bar.section ? bar.section.text.trim() || bar.section.marker.trim() : '';
    if (mark) info.rehearsalMark = mark;

    const navigation: Navigation[] = [];
    for (const direction of bar.directions ?? []) {
      const mapped = NAVIGATION.get(direction);
      if (mapped) navigation.push(mapped);
      else log.add('direction', undefined, i);
    }
    if (navigation.length > 0) info.navigation = navigation;

    // Tempo: the value at the start of the measure; changes inside it are reported.
    const automations = [...bar.tempoAutomations].sort((a, b) => a.ratioPosition - b.ratioPosition);
    let atStart: model.Automation | undefined;
    for (const a of automations) {
      if (a.ratioPosition <= 0) atStart = a;
      else log.add('tempoInsideMeasure', undefined, i);
      if (a.isLinear) log.add('tempoChange', undefined, i);
    }
    if (atStart && atStart.value > 0) {
      const value = Math.min(999, Math.round(atStart.value * 100) / 100);
      const text = atStart.text.trim() || undefined;
      if (value !== bpm || (text !== undefined && text !== tempoText)) {
        info.tempo = { metronome: { beat: { base: 4, dots: 0 }, bpm: value } };
        if (text !== undefined) info.tempo.text = text;
        bpm = value;
        tempoText = text;
      }
    }

    if (bar.tripletFeel !== model.TripletFeel.NoTripletFeel) log.add('tripletFeel', undefined, i);
    if (bar.isFreeTime) log.add('freeTime', undefined, i);
    return info;
  });
}
