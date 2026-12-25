// Prova audio: MIDI generato in memoria -> SpessaSynth -> Web Audio.
import { MIDIBuilder } from 'spessasynth_core';
import { Sequencer, WorkletSynthesizer } from 'spessasynth_lib';

window.play = async () => {
  const context = new AudioContext();
  await context.resume();
  await context.audioWorklet.addModule('node_modules/spessasynth_lib/dist/spessasynth_processor.min.js');
  const synth = new WorkletSynthesizer(context);
  const meter = context.createAnalyser();
  synth.connect(meter);
  meter.connect(context.destination);
  const bank = await (await fetch('node_modules/@coderline/alphatab/dist/soundfont/sonivox.sf3')).arrayBuffer();
  await synth.soundBankManager.addSoundBank(bank, 'main');
  await synth.isReady;

  // format: 1 è necessario per avere più tracce (il predefinito 0 fallisce su addTrack)
  const midi = new MIDIBuilder({ timeDivision: 480, initialTempo: 120, name: 'prova', format: 1 });
  midi.addTrack('chitarra');
  midi.programChange(0, 1, 0, 25);
  [64, 67, 71, 76].forEach((n, i) => {
    midi.noteOn(i * 480, 1, 0, n, 100);
    midi.noteOff(i * 480 + 460, 1, 0, n);
  });
  midi.flush();

  const sequencer = new Sequencer(synth);
  sequencer.loadNewSongList([{ binary: midi.writeMIDI() }]);
  sequencer.play();
  await new Promise((r) => setTimeout(r, 600));
  const samples = new Float32Array(meter.fftSize);
  meter.getFloatTimeDomainData(samples);
  return { time: sequencer.currentTime, level: Math.hypot(...samples) / Math.sqrt(samples.length) };
};
document.getElementById('play')?.addEventListener('click', async () => {
  document.getElementById('out').value = JSON.stringify(await window.play());
});
