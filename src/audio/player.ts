/**
 * The sound of the app (PLY-1, PLY-4): SpessaSynth in an audio worklet. The page sends each note a little
 * ahead of time, stamped with the moment of the audio clock when it must sound, so the
 * cursor and the sound read the same clock. Sounds and processor are local files; the `AudioContext` is
 * made at the first Play (architecture § 3.8).
 */
import { WorkletSynthesizer } from 'spessasynth_lib';
import processorUrl from 'spessasynth_lib/dist/spessasynth_processor.min.js?url';
import soundBankUrl from '../../resources/sounds/sonivox.sf2?url';
import probeUrl from './probe.worklet.js?url&no-inline';
import { BEND_RANGE, PITCH_CENTRE, type Song } from './song';

/** MIDI controller 1, the modulation wheel. */
const MODULATION = 1;

/** The channels of the notes sounded as they are written (PLY-7): the last pitched one, the first drum one. */
const PREVIEW_PITCHED = 15;
const PREVIEW_DRUMS = 9;
const PREVIEW_SECONDS = 0.6;

export interface PreviewSound {
  program: number;
  drums: boolean;
  velocity: number;
  /** 0 to 1: the volume of the part in the mixer. */
  gain: number;
}

export interface ChannelLevel {
  /** 0 to 1. */
  gain: number;
  muted: boolean;
}

/** What the end-to-end tests read; it changes nothing. */
export interface PlayerProbe {
  /** Frames of the audio clock where sound started after silence, and where it stopped. */
  onsets: number[];
  silences: number[];
  /** Largest sample of the last 128 frames. */
  level: number;
  /** Hz of a held plain tone, from its periods over the last 1024 frames. */
  frequency: number;
  sampleRate: number;
}

interface Engine {
  context: AudioContext;
  synth: WorkletSynthesizer;
}

/** How far ahead notes are sent to the synthesizer, and how often. */
const AHEAD_SECONDS = 0.12;
const TIMER_MS = 20;
/** The first note of a Play waits this long, so that the first batch arrives in time. */
const LEAD_SECONDS = 0.05;

/**
 * When a window starts to make sound, the system opens its audio session and the page may stop drawing for
 * a moment, up to most of a second. At the first Play, a tone too low and too soft to hear (20 Hz, -54 dB)
 * takes that moment, until the page draws steadily again (at most 2 s): the cursor is then on time from the
 * first note.
 */
async function prime(context: AudioContext): Promise<void> {
  const tone = new OscillatorNode(context, { frequency: 20 });
  const gain = new GainNode(context, { gain: 0.002 });
  tone.connect(gain).connect(context.destination);
  tone.start();
  await new Promise((resolve) => setTimeout(resolve, 300));
  await new Promise<void>((resolve) => {
    const deadline = performance.now() + 2000;
    let last = performance.now();
    let steady = 0;
    const tick = (now: number): void => {
      steady = now - last < 40 ? steady + 1 : 0;
      last = now;
      if (steady >= 10 || now > deadline) resolve();
      else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  tone.stop();
  tone.disconnect();
  gain.disconnect();
}

export class Player {
  private engine: Promise<Engine> | undefined;
  /** The engine once it is ready: what the synchronous getters read. */
  private started: Engine | undefined;
  private requestedChannels = 0;
  private song: Song | undefined;
  private levelsWanted = new Map<number, ChannelLevel>();
  private rate = 1;
  /** The song second at `anchorContext` on the audio clock; the song runs at `rate` from there. */
  private anchorSong = 0;
  private anchorContext = 0;
  private playing = false;
  /** Index of the next event to send. */
  private next = 0;
  private timer: ReturnType<typeof setInterval> | undefined;
  /** Until this moment of the audio clock, notes already sent may still arrive: the channels stay muted. */
  private quietUntil = 0;
  private quietTimer: ReturnType<typeof setTimeout> | undefined;
  private probe: PlayerProbe | undefined;
  /**
   * The clock of the synthesizer minus the audio clock. The synthesizer counts the frames it renders and
   * falls behind while it parses the sound bank; the difference then stays put.
   */
  private clockOffset = 0;
  private clockSamples: number[] = [];

  /** Sets up the audio the first time; later calls return the same engine. */
  private start(): Promise<Engine> {
    this.engine ??= (async () => {
      const context = new AudioContext({ latencyHint: 'interactive' });
      // The synthesizer answers only from a running context: it is made at the first Play, a user gesture.
      await context.resume();
      await context.audioWorklet.addModule(processorUrl);
      const synth = new WorkletSynthesizer(context, {
        audioNodeCreators: {
          worklet: (ctx, name, options) => {
            const node = new AudioWorkletNode(ctx, name, options);
            node.port.addEventListener('message', (event: MessageEvent) => {
              this.readClock(event.data, context);
            });
            return node;
          },
        },
      });
      synth.connect(context.destination);
      const bank = await (await fetch(soundBankUrl)).arrayBuffer();
      await synth.soundBankManager.addSoundBank(bank, 'main');
      await synth.isReady;
      // A dry sound: no reverb or chorus tail, so that Stop is silence at once.
      synth.setSystemParameter('effectsEnabled', false);
      await prime(context);
      this.started = { context, synth };
      return this.started;
    })();
    return this.engine;
  }

  /**
   * PLY-7: sounds the notes just written, at once, for `PREVIEW_SECONDS`. Not while a song plays. The first
   * call sets up the audio, so the first note comes a moment late.
   */
  async preview(keys: readonly number[], sound: PreviewSound): Promise<void> {
    if (this.playing || keys.length === 0) return;
    const { context, synth } = await this.start();
    if (context.state !== 'running') await context.resume();
    const channel = sound.drums ? PREVIEW_DRUMS : PREVIEW_PITCHED;
    const target = synth.midiChannels[channel];
    if (!target) return;
    target.setDrums(sound.drums);
    if (!sound.drums) synth.programChange(channel, sound.program);
    target.setSystemParameter('isMuted', false);
    target.setSystemParameter('gain', sound.gain);
    synth.pitchWheel(channel, PITCH_CENTRE);
    for (const key of keys) synth.noteOn(channel, key, sound.velocity);
    setTimeout(() => {
      for (const key of keys) synth.noteOff(channel, key);
    }, PREVIEW_SECONDS * 1000);
  }

  /** Loads a song, ready to play from its start. */
  async load(song: Song, channels: Map<number, ChannelLevel>): Promise<void> {
    const { context, synth } = await this.start();
    if (context.state !== 'running') await context.resume();
    this.halt();
    const needed = Math.max(song.metronomeChannel, song.countInChannel, ...song.channels.values()) + 1;
    // Channels are added in the worklet: ask once for the missing ones, then wait until they exist.
    for (let i = Math.max(synth.midiChannels.length, this.requestedChannels); i < needed; i++) synth.addNewChannel();
    this.requestedChannels = Math.max(this.requestedChannels, needed);
    const deadline = performance.now() + 2000;
    while (synth.midiChannels.length < needed && performance.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    synth.midiChannels.forEach((channel, index) => {
      channel.setDrums(song.drums.includes(index));
    });
    for (const { channel, program } of song.programs) {
      synth.programChange(channel, program);
      synth.pitchWheelRange(channel, BEND_RANGE);
    }
    await this.measureClock(synth, song.countInChannel);
    await this.warmUp(synth, song);
    this.song = song;
    this.anchorSong = 0;
    this.next = 0;
    this.levels(channels);
  }

  /** Plays from where the song is: its start after `load`, the moment of the pause after `pause`. */
  play(): void {
    const engine = this.started;
    if (!engine || !this.song || this.playing) return;
    const now = engine.context.currentTime;
    // After a pause the channels open again at `quietUntil` (with a margin for the timer): start later.
    this.anchorContext = Math.max(now + LEAD_SECONDS, this.quietUntil + 0.08);
    const from = this.anchorSong;
    this.next = this.song.events.findIndex((e) => e.seconds >= from);
    if (this.next < 0) this.next = this.song.events.length;
    this.playing = true;
    this.send();
    this.timer = setInterval(() => {
      this.send();
    }, TIMER_MS);
  }

  /** Pause and stop silence every voice at once: no note is left sounding. */
  pause(): void {
    if (this.playing && this.started) this.anchorSong = Math.max(0, this.songAt(this.started.context.currentTime));
    this.halt();
  }

  stop(): void {
    this.halt();
    this.song = undefined;
    this.anchorSong = 0;
  }

  /** PLY-4: the speed changes when the notes are sent, never their pitch. */
  setRate(rate: number): void {
    const engine = this.started;
    if (engine && this.playing) {
      const now = Math.max(engine.context.currentTime, this.anchorContext);
      this.anchorSong = this.songAt(now);
      this.anchorContext = now;
    }
    this.rate = rate;
  }

  /** PLY-4: volume, mute and solo, as levels of the synthesizer channels. */
  levels(channels: Map<number, ChannelLevel>): void {
    this.levelsWanted = new Map(channels);
    const engine = this.started;
    if (!engine || engine.context.currentTime < this.quietUntil) return;
    for (const [index, level] of channels) {
      const channel = engine.synth.midiChannels[index];
      if (!channel) continue;
      channel.setSystemParameter('gain', level.gain);
      channel.setSystemParameter('isMuted', level.muted);
    }
  }

  /**
   * The moment of the song that is heard now, in seconds: the audio clock at the output, as the device
   * reports it, turned into song time (PLY-2: the cursor follows what is heard).
   */
  heardTime(): number | undefined {
    const engine = this.started;
    if (!engine || !this.song) return undefined;
    if (!this.playing) return this.anchorSong;
    const { context } = engine;
    const { contextTime = 0, performanceTime = 0 } = context.getOutputTimestamp();
    // Right after the start the device may not have reported yet: then the output latency stands in.
    const reported = contextTime > 0 && performanceTime > 0;
    const heard = reported
      ? contextTime + (performance.now() - performanceTime) / 1000
      : context.currentTime - (context.outputLatency || context.baseLatency || 0);
    // What is heard can never be ahead of what has been rendered.
    return this.songAt(Math.min(heard, context.currentTime));
  }

  /** The song played to its end. */
  get finished(): boolean {
    const time = this.heardTime();
    return this.song !== undefined && time !== undefined && time >= this.song.durationSeconds;
  }

  /** What a synthesizer channel is set to, for the tests. */
  channelState(index: number): ChannelLevel | undefined {
    const channel = this.started?.synth.midiChannels[index];
    return channel ? { gain: channel.systemParameters.gain, muted: channel.systemParameters.isMuted } : undefined;
  }

  get playbackRate(): number {
    return this.rate;
  }

  /** Voices still sounding, all channels together. */
  get voices(): number {
    return this.started?.synth.voiceCount ?? 0;
  }

  /** Under the tests only: listens to the output with sample precision. */
  async listen(): Promise<PlayerProbe> {
    const { context, synth } = await this.start();
    if (this.probe) return this.probe;
    await context.audioWorklet.addModule(probeUrl);
    const node = new AudioWorkletNode(context, 'onset-probe');
    const probe: PlayerProbe = { onsets: [], silences: [], level: 0, frequency: 0, sampleRate: context.sampleRate };
    node.port.onmessage = (
      event: MessageEvent<{
        kind: 'onset' | 'silence' | 'level';
        frame: number;
        level: number;
        crossings?: number;
        frames?: number;
      }>,
    ) => {
      const { kind, frame, level, crossings, frames } = event.data;
      if (kind === 'level' && crossings !== undefined && frames) {
        probe.frequency = (crossings * context.sampleRate) / frames;
      }
      if (kind === 'onset') probe.onsets.push(frame);
      else if (kind === 'silence') probe.silences.push(frame);
      probe.level = level;
    };
    synth.connect(node);
    this.probe = probe;
    return probe;
  }

  /** The audio clock against the page clock, as the output device reports it. */
  outputTimestamp(): { contextTime: number; performanceTime: number } | undefined {
    const timestamp = this.started?.context.getOutputTimestamp();
    return timestamp
      ? { contextTime: timestamp.contextTime ?? 0, performanceTime: timestamp.performanceTime ?? 0 }
      : undefined;
  }

  /**
   * The synthesizer prepares the samples of a sound the first time it plays it, and that work can hold up the
   * page for a moment. Every sound of the song is played once here, at volume zero, before the music starts.
   */
  private async warmUp(synth: WorkletSynthesizer, song: Song): Promise<void> {
    const keys = new Map<number, Set<number>>();
    for (const e of song.events)
      if ('key' in e && e.velocity > 0) keys.set(e.channel, (keys.get(e.channel) ?? new Set()).add(e.key));
    for (const channel of keys.keys()) {
      synth.midiChannels[channel]?.setSystemParameter('isMuted', false);
      synth.midiChannels[channel]?.setSystemParameter('gain', 0);
    }
    for (const [channel, set] of keys) for (const key of set) synth.noteOn(channel, key, 1);
    await new Promise((resolve) => setTimeout(resolve, 60));
    synth.stopAll(true);
  }

  /**
   * Asks the synthesizer for its clock a few times in a row (a bank select that changes nothing comes back
   * as an event that carries it), so that the first notes are already on time.
   */
  private async measureClock(synth: WorkletSynthesizer, channel: number): Promise<void> {
    this.clockSamples = [];
    for (let ping = 0; ping < 8; ping++) {
      synth.controllerChange(channel, 0, 0);
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
  }

  /**
   * Messages of the synthesizer carry its clock. Each one arrives a little late, so the largest recent
   * difference is the closest to the truth.
   */
  private readClock(data: unknown, context: BaseAudioContext): void {
    const items: unknown[] = Array.isArray(data) ? data : [data];
    for (const item of items) {
      if (typeof item !== 'object' || item === null || !('currentTime' in item)) continue;
      const time = item.currentTime;
      if (typeof time !== 'number') continue;
      this.clockSamples.push(time - context.currentTime);
      if (this.clockSamples.length > 32) this.clockSamples.shift();
      this.clockOffset = Math.max(...this.clockSamples);
    }
  }

  private songAt(contextTime: number): number {
    return this.anchorSong + (contextTime - this.anchorContext) * this.rate;
  }

  private contextAt(songSeconds: number): number {
    return this.anchorContext + (songSeconds - this.anchorSong) / this.rate;
  }

  /** Sends the notes due before the audio clock is `AHEAD_SECONDS` further on. */
  private send(): void {
    const engine = this.started;
    const song = this.song;
    if (!engine || !song || !this.playing) return;
    const horizon = engine.context.currentTime + AHEAD_SECONDS;
    const { synth } = engine;
    while (this.next < song.events.length) {
      const event = song.events[this.next];
      if (!event) break;
      const time = this.contextAt(event.seconds);
      if (time > horizon) break;
      // The synthesizer reads `time` on its own clock.
      const when = { time: time + this.clockOffset };
      if ('control' in event) {
        if (event.control === 'pitch') synth.pitchWheel(event.channel, event.value, when);
        else synth.controllerChange(event.channel, MODULATION, event.value, when);
      } else if (event.velocity > 0) synth.noteOn(event.channel, event.key, event.velocity, when);
      else synth.noteOff(event.channel, event.key, when);
      this.next++;
    }
  }

  /**
   * Silence now. Notes already sent may still arrive in the next `AHEAD_SECONDS`: the channels stay muted
   * (a muted channel ignores note-ons) until they have, then take their levels again.
   */
  private halt(): void {
    clearInterval(this.timer);
    this.timer = undefined;
    const engine = this.started;
    const wasPlaying = this.playing;
    this.playing = false;
    if (!engine) return;
    const { context, synth } = engine;
    if (wasPlaying) {
      for (const channel of synth.midiChannels) channel.setSystemParameter('isMuted', true);
      this.quietUntil = context.currentTime + AHEAD_SECONDS + 0.02;
      clearTimeout(this.quietTimer);
      this.quietTimer = setTimeout(
        () => {
          synth.stopAll(true);
          this.levels(this.levelsWanted);
        },
        (AHEAD_SECONDS + 0.04) * 1000,
      );
    }
    synth.stopAll(true);
    // A bend or a vibrato cut by the stop must not stay on the channel.
    synth.midiChannels.forEach((_, index) => {
      synth.pitchWheel(index, PITCH_CENTRE);
      synth.controllerChange(index, MODULATION, 0);
    });
  }
}
