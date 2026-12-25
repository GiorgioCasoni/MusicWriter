/**
 * Playback (PLY-1…5): what plays, from where, and the cursor that follows it. The sound itself is in
 * `src/audio`; this module chooses the block, turns it into a song and keeps the state the interface shows.
 * Nothing here enters the document or its history.
 */
import { createStore } from 'zustand/vanilla';
import { useStore } from 'zustand';
import { buildSong, type Song } from '../../audio/song';
import { type ChannelLevel, Player } from '../../audio/player';
import { eventOnsets, measureDurations } from '../../core/model/invariants';
import { locateEvent } from '../../core/model/query';
import type { Fraction, MusicDocument } from '../../core/model/schema';
import {
  countIn,
  DEFAULT_LEVEL,
  perform,
  playedParts,
  positionOf,
  startingAt,
  writtenSound,
} from '../../core/performance/perform';
import { lastAtOrBefore } from '../../core/performance/tempo';
import { ZERO } from '../../core/model/time';
import { selectedEvents } from '../editor/actions';
import { editorStore, type EditorState } from '../editor/store';

export interface PartMix {
  /** 0 to 100. */
  volume: number;
  muted: boolean;
  solo: boolean;
}

export type PlaybackStatus = 'stopped' | 'starting' | 'playing' | 'paused';

/** Where the cursor is (PLY-2): a measure, an onset in it, and the events that start there. */
export interface CursorAt {
  blockId: string;
  measureIndex: number;
  onset: Fraction;
  eventIds: string[];
}

export interface PlaybackState {
  status: PlaybackStatus;
  cursor: CursorAt | null;
  /** 25 to 200 (PLY-4). */
  speed: number;
  metronome: boolean;
  countIn: boolean;
  /** PLY-7: a note sounds when it is written. On at first. */
  audition: boolean;
  /** By part id; a part not listed plays at full volume. Lasts as long as the window. */
  mix: Record<string, PartMix>;
}

export const SPEED = { min: 25, max: 200, step: 5 } as const;
export const DEFAULT_MIX: PartMix = { volume: 100, muted: false, solo: false };

/** Speed, metronome and count-in are kept from one session to the next, in the page's own storage. */
const STORAGE_KEY = 'musicWriter.playback';

function stored(): Pick<PlaybackState, 'speed' | 'metronome' | 'countIn' | 'audition'> {
  const fallback = { speed: 100, metronome: false, countIn: false, audition: true };
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as Partial<typeof fallback>;
    const speed = typeof value.speed === 'number' ? clampSpeed(value.speed) : fallback.speed;
    return {
      speed,
      metronome: typeof value.metronome === 'boolean' ? value.metronome : fallback.metronome,
      countIn: typeof value.countIn === 'boolean' ? value.countIn : fallback.countIn,
      audition: typeof value.audition === 'boolean' ? value.audition : fallback.audition,
    };
  } catch {
    return fallback;
  }
}

export const clampSpeed = (value: number): number =>
  Math.min(SPEED.max, Math.max(SPEED.min, Math.round(Number.isFinite(value) ? value : 100)));

export const playbackStore = createStore<PlaybackState>()(() => ({
  status: 'stopped',
  cursor: null,
  mix: {},
  ...stored(),
}));

export const usePlayback = <T>(selector: (state: PlaybackState) => T): T => useStore(playbackStore, selector);

const player = new Player();
let song: Song | undefined;
let songBlock: string | undefined;
let frame = 0;
/** Under the tests: when the cursor moved, by the clock of the page, and to which step. */
export const cursorLog: { time: number; step: number; seconds: number }[] = [];
let lastStep = -1;

/** What Play starts from: the selection, the tablature cursor, else the first score. */
export function playTarget(
  doc: MusicDocument,
  editor: Pick<EditorState, 'selection' | 'tabCursor' | 'blockFocus'>,
): { blockId: string; from?: { measureIndex: number; onset: Fraction } } | undefined {
  const { selection, tabCursor } = editor;
  if (selection?.kind === 'events') {
    const first = selectedEvents(doc, selection)[0];
    const at = first && locateEvent(doc, first.id);
    if (at) {
      const length = measureDurations(at.block.measures)[at.measureIndex];
      const onset = eventOnsets(at.voice, length)[at.eventIndex] ?? ZERO;
      return { blockId: at.block.id, from: { measureIndex: at.measureIndex, onset } };
    }
  }
  if (selection?.kind === 'measures') {
    return { blockId: selection.blockId, from: { measureIndex: selection.from, onset: ZERO } };
  }
  if (tabCursor) {
    const block = doc.blocks.find((b) => b.id === tabCursor.blockId);
    const measureIndex = block?.type === 'score' ? block.measures.findIndex((m) => m.id === tabCursor.measureId) : -1;
    if (measureIndex >= 0) return { blockId: tabCursor.blockId, from: { measureIndex, onset: tabCursor.onset } };
  }
  const chosen = doc.blocks.find((b) => b.id === editor.blockFocus?.blockId && b.type === 'score');
  const block = chosen ?? doc.blocks.find((b) => b.type === 'score');
  return block ? { blockId: block.id } : undefined;
}

/** The levels of the channels: volume, mute, and solo, which silences every part that is not soloed. */
function levels(): Map<number, ChannelLevel> {
  const result = new Map<number, ChannelLevel>();
  if (!song) return result;
  const { mix, metronome } = playbackStore.getState();
  const soloing = [...song.channels.keys()].some((id) => mix[id]?.solo);
  for (const [partId, channel] of song.channels) {
    const part = mix[partId] ?? DEFAULT_MIX;
    result.set(channel, { gain: part.volume / 100, muted: part.muted || (soloing && !part.solo) });
  }
  result.set(song.metronomeChannel, { gain: 1, muted: !metronome });
  result.set(song.countInChannel, { gain: 1, muted: false });
  return result;
}

const notify = (key: string, values?: Record<string, string>): void => {
  editorStore.getState().setNotice(values ? { key, values } : { key });
};

/** PLY-1: Play, or go on after a pause. */
export async function play(): Promise<void> {
  const state = playbackStore.getState();
  if (state.status === 'playing' || state.status === 'starting') return;
  if (state.status === 'paused' && song) {
    player.play();
    playbackStore.setState({ status: 'playing' });
    follow();
    return;
  }
  const doc = editorStore.getState().doc;
  const target = doc && playTarget(doc, editorStore.getState());
  const performance = doc && target && perform(doc, target.blockId);
  if (!doc || !target || !performance) {
    notify('playback.noScore');
    return;
  }
  const from = target.from ? (positionOf(performance, target.from.measureIndex, target.from.onset) ?? ZERO) : ZERO;
  const piece = startingAt(performance, from);
  if (piece.steps.length === 0) {
    notify('playback.nothing');
    return;
  }
  const firstMeasure = piece.steps[0]?.measureIndex ?? 0;
  song = buildSong(doc, piece, state.countIn ? { countIn: countIn(doc, target.blockId, firstMeasure) } : {});
  songBlock = target.blockId;
  // Parts that the mixer does not know yet start at full volume.
  const block = doc.blocks.find((b) => b.id === target.blockId);
  if (block?.type === 'score') {
    const mix = { ...state.mix };
    for (const part of playedParts(block)) mix[part.id] ??= DEFAULT_MIX;
    playbackStore.setState({ mix });
  }
  playbackStore.setState({ status: 'starting', cursor: null });
  try {
    await player.load(song, levels());
  } catch (error) {
    playbackStore.setState({ status: 'stopped' });
    notify('playback.failed', { reason: error instanceof Error ? error.message : String(error) });
    return;
  }
  // The cursor needs frames: when the audio device has just opened, the page may stop drawing for a moment.
  await steadyFrames();
  if (playbackStore.getState().status !== 'starting') return;
  player.setRate(playbackStore.getState().speed / 100);
  player.play();
  lastStep = -1;
  cursorLog.length = 0;
  playbackStore.setState({ status: 'playing' });
  follow();
}

/** Waits until the page draws a few frames in a row on time, at most 1.5 s. */
function steadyFrames(): Promise<void> {
  return new Promise((resolve) => {
    const deadline = performance.now() + 1500;
    let last = performance.now();
    let steady = 0;
    const tick = (now: number): void => {
      steady = now - last < 40 ? steady + 1 : 0;
      last = now;
      if (steady >= 5 || now > deadline) resolve();
      else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

export function pause(): void {
  if (playbackStore.getState().status !== 'playing') return;
  player.pause();
  cancelAnimationFrame(frame);
  playbackStore.setState({ status: 'paused' });
}

/** Stop: silence at once, and the cursor goes away; the next Play starts again from the selection. */
export function stop(): void {
  if (playbackStore.getState().status === 'stopped') return;
  player.stop();
  cancelAnimationFrame(frame);
  song = undefined;
  songBlock = undefined;
  playbackStore.setState({ status: 'stopped', cursor: null });
}

export function playPause(): void {
  if (playbackStore.getState().status === 'playing') pause();
  else void play();
}

/** At every frame: the step that is heard now, and the end of the song. */
function follow(): void {
  cancelAnimationFrame(frame);
  const tick = (): void => {
    const current = song;
    const time = player.heardTime();
    if (!current || time === undefined || playbackStore.getState().status !== 'playing') return;
    if (time >= current.durationSeconds || player.finished) {
      stop();
      return;
    }
    const index = lastAtOrBefore(current.steps, time);
    if (index !== lastStep) {
      lastStep = index;
      const step = current.steps[index];
      cursorLog.push({ time: performance.now(), step: index, seconds: step?.seconds ?? 0 });
      playbackStore.setState({
        cursor:
          step && songBlock
            ? { blockId: songBlock, measureIndex: step.measureIndex, onset: step.onset, eventIds: step.eventIds }
            : null,
      });
    }
    frame = requestAnimationFrame(tick);
  };
  frame = requestAnimationFrame(tick);
}

const save = (): void => {
  const { speed, metronome, countIn: bar, audition } = playbackStore.getState();
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ speed, metronome, countIn: bar, audition }));
  } catch {
    // Without storage the choices last as long as the window.
  }
};

export function setSpeed(value: number): void {
  const speed = clampSpeed(value);
  playbackStore.setState({ speed });
  player.setRate(speed / 100);
  save();
}

export function toggleMetronome(): void {
  playbackStore.setState((s) => ({ metronome: !s.metronome }));
  player.levels(levels());
  save();
}

export function toggleCountIn(): void {
  playbackStore.setState((s) => ({ countIn: !s.countIn }));
  save();
}

export function toggleAudition(): void {
  playbackStore.setState((s) => ({ audition: !s.audition }));
  save();
  notify(playbackStore.getState().audition ? 'notice.auditionOn' : 'notice.auditionOff');
}

/**
 * PLY-7: sounds the notes that a writing gesture added or changed, at the volume of their part. Only when
 * they all belong to one event: a paste or a bigger change stays silent.
 */
export function auditionChange(before: MusicDocument, after: MusicDocument): void {
  const { audition, mix } = playbackStore.getState();
  if (!audition) return;
  const sound = writtenSound(before, after);
  if (!sound) return;
  const part = mix[sound.partId] ?? DEFAULT_MIX;
  if (part.muted || part.volume === 0) return;
  void player.preview(sound.keys, {
    program: sound.instrument.midiProgram,
    drums: sound.instrument.kind === 'percussion',
    velocity: DEFAULT_LEVEL,
    gain: part.volume / 100,
  });
}

export function setMix(partId: string, patch: Partial<PartMix>): void {
  playbackStore.setState((s) => ({ mix: { ...s.mix, [partId]: { ...(s.mix[partId] ?? DEFAULT_MIX), ...patch } } }));
  player.levels(levels());
}

/** A change to the document stops the sound: what plays would no longer be what is written. */
editorStore.subscribe((state, before) => {
  if (state.doc !== before.doc) stop();
});

/** Under the tests only: what the sound is doing. */
export const playbackProbe = {
  player,
  song: (): Song | undefined => song,
  levels,
};
