// Prova import: crea un file .gp, lo rilegge e stampa il contenuto con la numerazione del nostro modello.
// Si usano solo importer/exporter di alphaTab: nessun rendering.
import * as alphaTab from '@coderline/alphatab';

const settings = new alphaTab.Settings();
const tex = new alphaTab.importer.AlphaTexImporter();
tex.initFromString(
  `\\title "Prova"
\\track "Chitarra"
\\staff {tabs}
\\tuning (E4 B3 G3 D3 A2 E2 B1)
0.1.8 1.2{h}.8 3.2.8 5.2{b (0 4)}.8 7.4{v}.2 | (0.7{pm} 2.6{pm} 2.5{pm}).2 12.1.2 |`,
  settings,
);
const bytes = new alphaTab.exporter.Gp7Exporter().export(tex.readScore(), settings);
const score = alphaTab.importer.ScoreLoader.loadScoreFromBytes(bytes, settings);

for (const track of score.tracks) {
  for (const staff of track.staves) {
    const strings = staff.tuning.length; // accordatura: dalla corda acuta, come nel nostro modello
    console.log(track.name, staff.tuning);
    for (const bar of staff.bars) {
      const beats = bar.voices[0].beats.map((beat) =>
        beat.notes
          // ATTENZIONE: in alphaTab la corda 1 è la più GRAVE. Nel nostro modello è la più acuta.
          .map((n) => `corda ${strings + 1 - n.string} tasto ${n.fret}${n.isHammerPullOrigin ? ' H/P' : ''}${n.hasBend ? ' bend' : ''}`)
          .join(' + '),
      );
      console.log(`  battuta ${bar.index + 1}:`, beats.join(' | '));
    }
  }
}
