// Under the end-to-end tests only: listens to the output of the synthesizer and reports, with the
// precision of one sample, where sound starts after silence and where it stops. It never changes the sound.
/* global AudioWorkletProcessor, registerProcessor, currentFrame */

/** Below this a sample counts as silence: about -66 dB. */
const THRESHOLD = 5e-4;
/** So many silent frames in a row end a sound: 10 ms at 48 kHz. */
const QUIET_FRAMES = 480;

class OnsetProbe extends AudioWorkletProcessor {
  constructor() {
    super();
    this.sounding = false;
    this.quiet = 0;
    this.blocks = 0;
    this.crossings = 0;
    this.firstCrossing = -1;
    this.lastCrossing = -1;
    this.previous = 0;
  }

  process(inputs) {
    const channels = inputs[0] ?? [];
    const frames = channels[0]?.length ?? 0;
    let peak = 0;
    for (let i = 0; i < frames; i++) {
      let sample = 0;
      for (const channel of channels) sample = Math.max(sample, Math.abs(channel[i] ?? 0));
      peak = Math.max(peak, sample);
      // Rising zero crossings of the first channel, placed between two samples: the pitch of a held tone.
      const first = channels[0]?.[i] ?? 0;
      if (this.previous < 0 && first >= 0) {
        const at = currentFrame + i - first / (first - this.previous);
        if (this.firstCrossing < 0) this.firstCrossing = at;
        this.lastCrossing = at;
        this.crossings++;
      }
      this.previous = first;
      if (sample >= THRESHOLD) {
        if (!this.sounding) this.port.postMessage({ kind: 'onset', frame: currentFrame + i, level: sample });
        this.sounding = true;
        this.quiet = 0;
      } else if (this.sounding && ++this.quiet >= QUIET_FRAMES) {
        this.sounding = false;
        this.port.postMessage({ kind: 'silence', frame: currentFrame + i, level: sample });
      }
    }
    if (++this.blocks % 8 === 0) {
      this.port.postMessage({
        kind: 'level',
        frame: currentFrame,
        level: peak,
        // Whole periods between the first and the last crossing of the window.
        crossings: Math.max(0, this.crossings - 1),
        frames: this.lastCrossing - this.firstCrossing,
      });
      this.crossings = 0;
      this.firstCrossing = -1;
      this.lastCrossing = -1;
    }
    return true;
  }
}

registerProcessor('onset-probe', OnsetProbe);
