/**
 * From a performance to the timed sound events of the synthesizer (architecture § 3.8). One channel per
 * part; percussion, the metronome and the count-in each have a drum channel of their own, so that the mixer
 * can silence each one alone (PLY-4, PLY-5). Times are seconds of the song, at speed 100%.
 */
import { add } from '../core/model/time';
import type { Fraction, MusicDocument } from '../core/model/schema';
import { type BendPoint, type Click, type Performance, playedParts } from '../core/performance/perform';
import { secondsAt, secondsPerWhole } from '../core/performance/tempo';

/** Index 9 of each group of sixteen is a drum channel in General MIDI. */
const DRUMS = 9;
/** Hi and low wood block: the accented first beat and the others. */
const CLICK_ACCENT = 76;
const CLICK = 77;
const CLICK_VELOCITY = 100;
const CLICK_SECONDS = 0.05;

/** A note starting (velocity above 0) or ending (velocity 0) on a channel. */
export interface NoteEvent {
  seconds: number;
  channel: number;
  key: number;
  velocity: number;
}

/**
 * A channel control (PLY-6): the pitch wheel, 0–16383 with 8192 in the middle, over `BEND_RANGE` semitones;
 * or the modulation wheel, 0–127, which makes the vibrato of the sounds.
 */
export interface ControlEvent {
  seconds: number;
  channel: number;
  control: 'pitch' | 'modulation';
  value: number;
}

export type SoundEvent = NoteEvent | ControlEvent;

/** Semitones of the pitch wheel on every pitched channel: room for a slide of an octave. */
export const BEND_RANGE = 12;
export const PITCH_CENTRE = 8192;
/** Modulation of a note with vibrato. */
const VIBRATO_DEPTH = 80;
/** Seconds between two steps of a moving pitch. */
const BEND_STEP_SECONDS = 0.02;

const wheel = (semitones: number): number =>
  Math.min(16383, Math.max(0, Math.round(PITCH_CENTRE + (semitones / BEND_RANGE) * 8191)));

/** The pitch wheel along a bend, from the start of the note to its end, then back to the middle. */
function bendEvents(points: readonly BendPoint[], start: number, end: number, channel: number): ControlEvent[] {
  const events: ControlEvent[] = [];
  const at = (share: Fraction): number => start + (share[0] / share[1]) * (end - start);
  const push = (seconds: number, semitones: number): void => {
    const value = wheel(semitones);
    if (events[events.length - 1]?.value !== value) events.push({ seconds, channel, control: 'pitch', value });
  };
  points.forEach((point, i) => {
    const previous = points[i - 1];
    const to = at(point.at);
    if (previous) {
      const from = at(previous.at);
      const steps = Math.max(1, Math.ceil((to - from) / BEND_STEP_SECONDS));
      for (let s = 1; s < steps; s++) {
        push(
          from + ((to - from) * s) / steps,
          previous.semitones + ((point.semitones - previous.semitones) * s) / steps,
        );
      }
    }
    push(to, point.semitones);
  });
  events.push({ seconds: end, channel, control: 'pitch', value: PITCH_CENTRE });
  return events;
}

export interface Song {
  /** Sorted by time; at the same time, endings come before beginnings. */
  events: SoundEvent[];
  /** The General MIDI program of each pitched channel. */
  programs: { channel: number; program: number }[];
  /** Channels that play drum sounds. */
  drums: number[];
  /** Synthesizer channel of each part that plays. */
  channels: Map<string, number>;
  metronomeChannel: number;
  countInChannel: number;
  /** The count-in comes first: the music starts after it. */
  countInSeconds: number;
  /** Where the cursor goes, in seconds from the start of the song, count-in included. */
  steps: { seconds: number; measureIndex: number; onset: Fraction; eventIds: string[] }[];
  /** Seconds of the whole song, count-in included. */
  durationSeconds: number;
}

/**
 * Channels for the parts: pitched parts take the free channels in order, skipping every drum channel; drum
 * parts, the metronome and the count-in take the next drum channels (9, 25, 41…).
 */
export function assignChannels(drumParts: readonly boolean[]): { parts: number[]; metronome: number; countIn: number } {
  let nextPitched = 0;
  let nextDrums = DRUMS;
  const pitched = (): number => {
    if (nextPitched % 16 === DRUMS) nextPitched++;
    return nextPitched++;
  };
  const drums = (): number => {
    const channel = nextDrums;
    nextDrums += 16;
    return channel;
  };
  const parts = drumParts.map((drum) => (drum ? drums() : pitched()));
  return { parts, metronome: drums(), countIn: drums() };
}

export interface SongOptions {
  /** The count-in bar, if asked for (PLY-5). */
  countIn?: { length: Fraction; clicks: Click[] };
}

/** At the same time: endings, then controls, then beginnings. */
const rank = (e: SoundEvent): number => ('control' in e ? 1 : e.velocity > 0 ? 2 : 0);
const order = (a: SoundEvent, b: SoundEvent): number =>
  a.seconds - b.seconds || rank(a) - rank(b) || a.channel - b.channel;

export function buildSong(doc: MusicDocument, performance: Performance, options: SongOptions = {}): Song {
  const block = doc.blocks.find((b) => b.id === performance.blockId);
  const parts = block?.type === 'score' ? playedParts(block) : [];
  const instruments = parts.map((p) => doc.instruments.find((i) => i.id === p.instrumentId));
  const assigned = assignChannels(instruments.map((i) => i?.kind === 'percussion'));
  const first = performance.tempos[0];
  const bar = options.countIn;
  const countInSeconds = bar && first ? (bar.length[0] / bar.length[1]) * secondsPerWhole(first) : 0;
  const at = (whole: Fraction): number => countInSeconds + secondsAt(performance.tempos, whole);

  const events: SoundEvent[] = [];
  const programs: Song['programs'] = [];
  const drums: number[] = [assigned.metronome, assigned.countIn];
  const channels = new Map<string, number>();
  parts.forEach((part, i) => {
    const channel = assigned.parts[i] ?? 0;
    const instrument = instruments[i];
    channels.set(part.id, channel);
    if (instrument?.kind === 'percussion') drums.push(channel);
    else if (instrument) programs.push({ channel, program: instrument.midiProgram });
    for (const note of performance.notes) {
      if (note.partId !== part.id) continue;
      const start = at(note.start);
      const end = at(add(note.start, note.length));
      events.push({ seconds: start, channel, key: note.midi, velocity: note.velocity });
      events.push({ seconds: end, channel, key: note.midi, velocity: 0 });
      if (note.bend && instrument?.kind !== 'percussion') events.push(...bendEvents(note.bend, start, end, channel));
      if (note.vibrato) {
        events.push({ seconds: start, channel, control: 'modulation', value: VIBRATO_DEPTH });
        events.push({ seconds: end, channel, control: 'modulation', value: 0 });
      }
    }
  });

  const click = (seconds: number, channel: number, accent: boolean): void => {
    const key = accent ? CLICK_ACCENT : CLICK;
    events.push({ seconds, channel, key, velocity: CLICK_VELOCITY });
    events.push({ seconds: seconds + CLICK_SECONDS, channel, key, velocity: 0 });
  };
  for (const c of performance.clicks) click(at(c.at), assigned.metronome, c.accent);
  if (bar && first)
    for (const c of bar.clicks) click((c.at[0] / c.at[1]) * secondsPerWhole(first), assigned.countIn, c.accent);

  return {
    events: events.sort(order),
    programs,
    drums,
    channels,
    metronomeChannel: assigned.metronome,
    countInChannel: assigned.countIn,
    countInSeconds,
    steps: performance.steps.map((s) => ({
      seconds: at(s.at),
      measureIndex: s.measureIndex,
      onset: s.onset,
      eventIds: s.eventIds,
    })),
    durationSeconds: at(performance.end),
  };
}
