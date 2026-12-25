# Music Writer

Un'app desktop per scrivere spartiti, tablature per chitarra, diagrammi di accordi e canzoni con gli accordi, ed esportarli in PDF e PNG. Funziona senza internet: niente account, niente telemetria, nessuna richiesta di rete.

*English: [README.md](README.md).*

## Che cosa fa

- **Spartiti e tablature.** Le note si scrivono con il mouse sul rigo, o scrivendo i numeri dei tasti sulla tablatura. Più voci, gruppi irregolari, legature di valore e di portamento, abbellimenti, dinamiche e forcelle, articolazioni e ornamenti, ritornelli e finali, D.C., D.S., Coda e Fine. Batteria con la sua mappa. Tecniche della chitarra: hammer-on e pull-off, slide, bending, vibrato, palm mute, let ring, note stoppate, armonici.
- **Accordi.** Sigle sopra il rigo, diagrammi per chitarra, altri strumenti a tasti e pianoforte, disegnati con il mouse o scelti da una libreria; progressioni in griglia.
- **Canzoni.** Testo con gli accordi sopra le sillabe, diviso in sezioni.
- **Pagine.** Un documento è una sequenza di blocchi (spartiti, canzoni, diagrammi, progressioni, testo) impaginati come verranno stampati.
- **Esportazione.** PDF vettoriale con i caratteri incorporati; PNG di pagine intere a 150, 300 o 600 dpi; PNG o PDF ritagliato della selezione, per mettere la musica in altri documenti; copia come immagine; stampa.
- **Riascolto.** Riproduci, pausa e stop con un cursore che segue la musica; velocità, metronomo, battuta di anticipo, mixer degli strumenti. Le note suonano mentre le scrivi.
- **Importazione Guitar Pro.** File da `.gp3` a `.gp`, con un resoconto di ciò che non è stato possibile portare.
- **Interfaccia** in italiano e inglese, tema chiaro e scuro. L'app non aggiunge né suggerisce musica sua: sulla pagina c'è ciò che hai scritto tu.

## Installazione

Scarica il pacchetto per il tuo sistema dalla pagina delle versioni. Le istruzioni passo per passo per ogni sistema sono in [docs/installation.md](docs/installation.md); per imparare a usare l'app, parti da [docs/getting-started.md](docs/getting-started.md) (entrambe in inglese).

| Sistema | Pacchetto |
|---|---|
| Windows 10 e 11 | `Music-Writer-setup.exe` |
| macOS (Intel e Apple Silicon) | `Music-Writer-x64.dmg`, `Music-Writer-arm64.dmg` |
| Linux | `Music-Writer.AppImage`, `Music-Writer-amd64.deb` |

I pacchetti **non sono firmati**: un certificato di firma costa ogni anno. La prima volta il sistema avvisa che lo sviluppatore è sconosciuto.

- **Windows.** SmartScreen mostra «Windows ha protetto il PC»: fai clic su *Ulteriori informazioni*, poi su *Esegui comunque*.
- **macOS.** La prima volta fai clic con il tasto destro sull'app in Applicazioni, scegli *Apri*, poi di nuovo *Apri*. Se macOS rifiuta ancora, apri *Impostazioni di Sistema › Privacy e sicurezza* e fai clic su *Apri comunque*.
- **Linux.** Rendi eseguibile l'AppImage (`chmod +x Music-Writer.AppImage`) e avviala, oppure installa il `.deb` con `sudo apt install ./Music-Writer-amd64.deb`.

Il pacchetto per Windows è stato provato su un'installazione pulita. Quelli per macOS e Linux li prepara la pipeline di GitHub e non sono ancora stati provati su macchine pulite.

## Licenza

Music Writer è © 2026 Giorgio Casoni ed è distribuito con la [PolyForm Noncommercial License 1.0.0](LICENSE.md) (testo ufficiale in inglese). Lo puoi usare, studiare, modificare e condividere per qualunque scopo **non commerciale**. Vendere l'app, o usarla in un prodotto o servizio commerciale, richiede una licenza a parte dell'autore.

**Ciò che scrivi con Music Writer è tuo.** Spartiti, tablature, diagrammi, canzoni e i file esportati sono opere tue, non parte del software: puoi usarli come vuoi, anche venderli.

Questa licenza rende il codice pubblico, ma non è «open source» nel senso dell'Open Source Initiative, che non ammette limiti all'uso commerciale.

L'app contiene componenti di terze parti, ciascuno con la sua licenza (MIT, Apache-2.0, ISC, OFL-1.1, MPL-2.0): l'elenco completo con i testi è nell'app, in *Aiuto › Informazioni e licenze*. alphaTab, usato per leggere i file Guitar Pro, è sotto MPL-2.0; il suo codice sorgente è su <https://github.com/CoderLine/alphaTab>.

## Compilare dal codice

Node.js 22.18 o successivo.

```sh
npm install
npm run dev        # l'app, che si ricarica a ogni modifica
npm run check      # tutti i controlli: tipi, lint, formato, test unitari, end-to-end e di immagine, licenze
npm run package    # il pacchetto installabile per questo sistema, in release/
```

I documenti in [`docs/`](docs/) (in inglese) descrivono come funziona l'app e come è costruita: [guida introduttiva](docs/getting-started.md), [installazione](docs/installation.md), [specifica](docs/01-specification.md), [interfaccia](docs/02-interface.md), [architettura](docs/03-architecture.md), [modello dei dati](docs/04-data-model.md), [motore grafico](docs/05-engraving.md), [test](docs/06-testing.md) e [misure delle prestazioni](docs/performance.md).

## Contribuire

Vedi [CONTRIBUTING.md](CONTRIBUTING.md) (in inglese). Le modifiche sono elencate in [CHANGELOG.md](CHANGELOG.md).
