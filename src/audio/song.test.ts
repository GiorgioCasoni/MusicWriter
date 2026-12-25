import { describe, expect, it } from 'vitest';
import { countIn, perform } from '../core/performance/perform';
import { loadExample } from '../core/testing';
import { assignChannels, BEND_RANGE, buildSong, type NoteEvent, PITCH_CENTRE, type SoundEvent } from './song';
import type { ScoreBlock } from '../core/model/schema';

const noteEvents = (events: readonly SoundEvent[]): NoteEvent[] => events.filter((e): e is NoteEvent => 'key' in e);

describe('sound events for the synthesizer (architecture § 3.8)', () => {
  it('pitched parts skip the drum channels; drums, metronome and count-in get one each', () => {
    expect(assignChannels([false, true, false])).toEqual({ parts: [0, 9, 1], metronome: 25, countIn: 41 });
    const many = assignChannels(Array.from({ length: 17 }, () => false));
    expect(many.parts.slice(8, 11)).toEqual([8, 10, 11]);
    expect(many.parts[15]).toBe(16);
    expect(many.parts.includes(9)).toBe(false);
  });

  it('PLY-3: example 02: every sound on the channel of its part, after the count-in, at ♩ = 84', () => {
    const doc = loadExample('02-voce-e-pianoforte.mwr');
    const performance = perform(doc, 'b81');
    if (!performance) throw new Error('no score');
    const song = buildSong(doc, performance, { countIn: countIn(doc, 'b81', 0) });
    const voice = song.channels.get('pv');
    const piano = song.channels.get('pp');
    expect([voice, piano]).toEqual([0, 1]);
    expect(song.programs).toEqual([
      { channel: 0, program: 52 },
      { channel: 1, program: 0 },
    ]);
    const starts = noteEvents(song.events).filter((e) => e.velocity > 0);
    const music = starts.filter((e) => e.channel === voice || e.channel === piano);
    expect(music).toHaveLength(performance.notes.length);
    const quarter = 60 / 84;
    // The count-in lasts one 3/4 measure: three quarters before the first note.
    expect(song.countInSeconds).toBeCloseTo(3 * quarter, 9);
    expect(Math.min(...music.map((e) => e.seconds))).toBeCloseTo(3 * quarter, 9);
    const clicks = starts.filter((e) => e.channel === song.countInChannel).map((e) => e.seconds);
    expect(clicks.map((s) => s / quarter)).toEqual([0, 1, 2].map((n) => expect.closeTo(n, 9) as unknown as number));
    expect(starts.filter((e) => e.channel === song.metronomeChannel)).toHaveLength(performance.clicks.length);
    expect(song.drums.sort()).toEqual([song.metronomeChannel, song.countInChannel].sort());
    expect(song.durationSeconds).toBeCloseTo(song.countInSeconds + (41 / 8) * 4 * quarter, 9);
    expect(song.steps[0]?.seconds).toBeCloseTo(song.countInSeconds, 9);
  });

  it('every note ends after it starts, and at the same moment an ending comes before a beginning', () => {
    const doc = loadExample('02-voce-e-pianoforte.mwr');
    const performance = perform(doc, 'b81');
    if (!performance) throw new Error('no score');
    const events = noteEvents(buildSong(doc, performance).events);
    for (let i = 1; i < events.length; i++) {
      const [a, b] = [events[i - 1], events[i]];
      if (!a || !b) continue;
      expect(a.seconds <= b.seconds).toBe(true);
      if (a.seconds === b.seconds) expect(a.velocity > 0 && b.velocity === 0).toBe(false);
    }
    const open = new Map<string, number>();
    for (const e of events) {
      const key = `${String(e.channel)}:${String(e.key)}`;
      open.set(key, (open.get(key) ?? 0) + (e.velocity > 0 ? 1 : -1));
      expect(open.get(key)).toBeGreaterThanOrEqual(0);
    }
    expect([...open.values()].every((n) => n === 0)).toBe(true);
  });

  it('example 01: the guitar keeps its program and plays without a count-in', () => {
    const doc = loadExample('01-documento-misto.mwr');
    const performance = perform(doc, 'b31');
    if (!performance) throw new Error('no score');
    const song = buildSong(doc, performance);
    expect(song.programs).toEqual([{ channel: 0, program: 25 }]);
    expect(song.countInSeconds).toBe(0);
    expect(song.events.filter((e) => e.channel === song.countInChannel)).toEqual([]);
  });

  it('PLY-6: a bend moves the pitch wheel while the note sounds and puts it back at the end; vibrato modulates', () => {
    const doc = loadExample('02-voce-e-pianoforte.mwr');
    const block = doc.blocks.find((b): b is ScoreBlock => b.id === 'b81' && b.type === 'score');
    const event = block?.parts[0]?.measures[1]?.rows[0]?.voices[0]?.events.find((e) => e.type === 'notes');
    const written = event?.notes[0];
    if (!event || !written) throw new Error('no note');
    written.bend = { kind: 'bend', quarterTones: 4 };
    written.vibrato = true;
    const performance = perform(doc, 'b81');
    if (!performance) throw new Error('no score');
    const song = buildSong(doc, performance);
    const channel = song.channels.get('pv');
    // The bend starts with its note: the first move of the wheel tells which note it is.
    const first = song.events.find((e) => 'control' in e && e.control === 'pitch');
    const start = noteEvents(song.events).find(
      (e) => e.channel === channel && e.velocity > 0 && e.seconds === first?.seconds,
    );
    const end = noteEvents(song.events).find(
      (e) => e.channel === channel && e.key === start?.key && e.velocity === 0 && e.seconds > start.seconds,
    );
    if (!start || !end) throw new Error('no sound');
    // The note is inside a repeat: its first time only.
    const wheel = song.events.filter(
      (e) =>
        'control' in e &&
        e.control === 'pitch' &&
        e.channel === channel &&
        e.seconds >= start.seconds &&
        e.seconds <= end.seconds,
    );
    const values = wheel.map((e) => ('value' in e ? e.value : 0));
    // Up by two semitones of the twelve the wheel covers, never down, then back to the middle.
    expect(Math.max(...values)).toBe(Math.round(PITCH_CENTRE + (2 / BEND_RANGE) * 8191));
    expect(values.every((v, i) => i === 0 || i === values.length - 1 || v >= (values[i - 1] ?? 0))).toBe(true);
    expect(values[values.length - 1]).toBe(PITCH_CENTRE);
    expect(wheel[wheel.length - 1]?.seconds).toBeCloseTo(end.seconds, 9);
    const modulation = song.events.filter((e) => 'control' in e && e.control === 'modulation');
    expect(modulation.map((e) => e.seconds).slice(0, 2)).toEqual([start.seconds, end.seconds]);
  });
});
