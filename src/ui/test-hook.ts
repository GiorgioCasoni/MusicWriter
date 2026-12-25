/**
 * Read-only view of the layout for the end-to-end and golden tests, installed only when the main
 * process says the app runs under them. It never changes the document.
 */
import { stepsBelowTop } from '../core/input/staff';
import type { MusicDocument } from '../core/model/schema';
import { clefAt, type Hit, hitTest, onsetX } from '../engraving/hit/hit-map';
import type { EngravedDocument, HitRegion } from '../engraving/types';
import { pageToPng } from '../export/png';
import { embeddablePageFonts } from './fonts';
import type { PlayerProbe } from '../audio/player';
import { cursorLog, playbackProbe, playbackStore } from './playback/playback';
import type { PlaybackProbeState, SerializableHit, TestHook } from './test-hook-api';

const round = (value: number): number => Math.round(value * 10) / 10;

function serialize(hit: Hit | undefined): SerializableHit | undefined {
  if (!hit) return undefined;
  if (hit.kind === 'head') {
    const { eventId, noteIndex, onTab } = hit.region;
    return noteIndex === undefined ? { kind: 'head', eventId, onTab } : { kind: 'head', eventId, noteIndex, onTab };
  }
  const { region } = hit;
  return {
    kind: 'staff',
    partId: region.partId,
    rowId: region.rowId,
    measureIndex: region.measureIndex,
    tab: region.tab,
    stepsBelowTop: hit.stepsBelowTop,
    ...(hit.string !== undefined ? { string: hit.string } : {}),
    ...(hit.nearestEventId !== undefined ? { nearestEventId: hit.nearestEventId } : {}),
  };
}

export interface TestHookSource {
  engraved: () => EngravedDocument | undefined;
  document: () => MusicDocument | undefined;
  whenLaidOut: (full: boolean) => Promise<void>;
  open: (text: string, name: string) => Promise<boolean>;
  lastLayoutMs: () => number;
  lastLayoutKind: () => 'full' | 'partial' | undefined;
  lastLayoutWhere: () => 'view' | 'window' | undefined;
  relayout: () => Promise<number>;
  failOnPurpose: (id: string, fail: boolean) => void;
}

let probe: PlayerProbe | undefined;

function playbackState(): PlaybackProbeState {
  const { player } = playbackProbe;
  const song = playbackProbe.song();
  const { status, cursor } = playbackStore.getState();
  const channels: PlaybackProbeState['channels'] = {};
  const describe = (name: string, channel: number): void => {
    const level = player.channelState(channel);
    channels[name] = level ? { channel, ...level } : undefined;
  };
  for (const [partId, channel] of song?.channels ?? []) describe(partId, channel);
  if (song) {
    describe('metronome', song.metronomeChannel);
    describe('countIn', song.countInChannel);
  }
  return {
    status,
    cursor: cursor ? { measureIndex: cursor.measureIndex, eventIds: cursor.eventIds } : null,
    voices: player.voices,
    heard: player.heardTime(),
    rate: player.playbackRate,
    level: probe?.level ?? 0,
    onsets: [...(probe?.onsets ?? [])],
    silences: [...(probe?.silences ?? [])],
    frequency: probe?.frequency ?? 0,
    sampleRate: probe?.sampleRate ?? 0,
    output: player.outputTimestamp(),
    cursorLog: [...cursorLog],
    steps: song?.steps.map((s) => s.seconds) ?? [],
    countInSeconds: song?.countInSeconds ?? 0,
    durationSeconds: song?.durationSeconds ?? 0,
    channels,
  };
}

export function installTestHook(source: TestHookSource): void {
  const pageOf = (number: number) => source.engraved()?.pages.find((p) => p.number === number);
  const hook: TestHook = {
    open: source.open,
    document: () => {
      const doc = source.document();
      return doc ? (JSON.parse(JSON.stringify(doc)) as unknown) : undefined;
    },
    whenLaidOut: (full = false) => source.whenLaidOut(full),
    slices: () =>
      (source.engraved()?.pages ?? []).map((p) => ({
        widthMm: p.widthMm,
        heightMm: p.heightMm,
        slices: p.slices.map(({ slice, x, y }) => ({ blockId: slice.blockId, x, y, heightMm: slice.heightMm })),
        items: p.slices.flatMap(({ slice, x, y }) =>
          slice.hits.flatMap((h) =>
            h.kind === 'item'
              ? [
                  {
                    blockId: h.blockId,
                    itemId: h.itemId,
                    x: x + h.bounds.x,
                    y: y + h.bounds.y,
                    w: h.bounds.w,
                    h: h.bounds.h,
                  },
                ]
              : [],
          ),
        ),
      })),
    pointFor: (target) => {
      for (const page of source.engraved()?.pages ?? []) {
        for (const { slice, x, y } of page.slices) {
          for (const region of slice.hits) {
            if (region.kind !== 'staff' || region.tab !== (target.tab ?? false)) continue;
            if (region.partId !== target.partId || region.rowId !== target.rowId) continue;
            if (region.measureIndex !== target.measureIndex) continue;
            const onset = target.onset ?? [0, 1];
            const steps = target.pitch ? stepsBelowTop(clefAt(region, onset), target.pitch) : (target.steps ?? 4);
            return {
              page: page.number,
              widthMm: page.widthMm,
              heightMm: page.heightMm,
              x: x + onsetX(region, onset),
              y: y + region.topLineY + (steps * region.lineSpacing) / 2,
            };
          }
        }
      }
      return undefined;
    },
    lastLayoutMs: source.lastLayoutMs,
    lastLayoutKind: source.lastLayoutKind,
    lastLayoutWhere: source.lastLayoutWhere,
    relayout: source.relayout,
    failOnPurpose: source.failOnPurpose,
    playback: {
      listen: async () => {
        probe = await playbackProbe.player.listen();
      },
      state: playbackState,
    },
    describe: () =>
      source.engraved()?.pages.map((page) => ({
        page: page.number,
        size: [page.widthMm, page.heightMm],
        slices: page.slices.map(({ slice, y }) => {
          const heads = slice.hits.filter((h): h is Extract<HitRegion, { kind: 'head' }> => h.kind === 'head');
          const staves = slice.hits.filter((h) => h.kind === 'staff');
          return {
            block: slice.blockId,
            y: round(y),
            height: round(slice.heightMm),
            ...(staves.length > 0 ? { measures: [...new Set(staves.map((s) => s.measureIndex + 1))] } : {}),
            ...(heads.length > 0
              ? {
                  heads: heads.map(
                    (h) =>
                      `${h.eventId}${h.onTab ? ':tab' : ''}@${round(h.bounds.x + h.bounds.w / 2)},${round(y + h.bounds.y + h.bounds.h / 2)}`,
                  ),
                }
              : {}),
          };
        }),
      })),
    heads: () =>
      (source.engraved()?.pages ?? []).flatMap((page) =>
        page.slices.flatMap(({ slice, x, y }) =>
          slice.hits.flatMap((h) =>
            h.kind === 'head'
              ? [
                  {
                    page: page.number,
                    widthMm: page.widthMm,
                    heightMm: page.heightMm,
                    eventId: h.eventId,
                    ...(h.noteIndex !== undefined ? { noteIndex: h.noteIndex } : {}),
                    onTab: h.onTab,
                    x: x + h.bounds.x + h.bounds.w / 2,
                    y: y + h.bounds.y + h.bounds.h / 2,
                  },
                ]
              : [],
          ),
        ),
      ),
    items: () =>
      (source.engraved()?.pages ?? []).flatMap((page) =>
        page.slices.flatMap(({ slice, x, y }) =>
          slice.hits.flatMap((h) =>
            h.kind === 'item'
              ? [
                  {
                    page: page.number,
                    widthMm: page.widthMm,
                    heightMm: page.heightMm,
                    blockId: h.blockId,
                    itemId: h.itemId,
                    x: x + h.bounds.x + h.bounds.w / 2,
                    y: y + h.bounds.y + h.bounds.h / 2,
                  },
                ]
              : [],
          ),
        ),
      ),
    songRows: () =>
      (source.engraved()?.pages ?? []).flatMap((page) =>
        page.slices.flatMap(({ slice, x, y }) =>
          slice.hits.flatMap((h) =>
            h.kind === 'lyric'
              ? [
                  {
                    page: page.number,
                    widthMm: page.widthMm,
                    heightMm: page.heightMm,
                    blockId: h.blockId,
                    sectionId: h.sectionId,
                    lineId: h.lineId,
                    ox: x,
                    oy: y,
                    width: h.bounds.w,
                    textTop: h.textTop,
                    textHeight: h.textHeight,
                    chordBand: h.chordBand,
                    carets: h.carets,
                    chords: h.chords,
                    lastRow: h.lastRow,
                  },
                ]
              : [],
          ),
        ),
      ),
    png: async (number, dpi, whiteBackground) => {
      const page = pageOf(number);
      if (!page) return undefined;
      const bytes = await pageToPng(page.svg, dpi, { fonts: await embeddablePageFonts(), whiteBackground });
      let binary = '';
      for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      return btoa(binary);
    },
    hit: (number, x, y, staffOnly = false) => {
      const page = pageOf(number);
      if (!page) return undefined;
      const slices = page.slices.map(({ slice, x: sx, y: sy }) => ({
        x: sx,
        y: sy,
        hits: staffOnly ? slice.hits.filter((h) => h.kind === 'staff') : slice.hits,
      }));
      return serialize(hitTest(slices, x, y));
    },
  };
  Object.assign(window, { __musicWriterTest: hook });
}
