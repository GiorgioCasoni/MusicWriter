import { setBlockProperties } from '../../core/commands/blocks';
import { PlaybackSection } from '../playback/PlaybackSection';
import { TextProperties } from '../text/TextProperties';
import { DocumentProperties } from './DocumentProperties';
import { useFailingPanel } from '../blocks/failing';
import {
  type MeasureAttributes,
  setKey,
  setMeasureAttributes,
  setPickup,
  setTimeSignature,
} from '../../core/commands/measures';
import { setNoteProperties } from '../../core/commands/notes';
import { removeSpan, setClefChange, setPartProperties, setSpanSide } from '../../core/commands/structure';
import { measureDurations } from '../../core/model/invariants';
import { findScore, keyAt, locateEvent } from '../../core/model/query';
import type { Clef, Duration, MeasureInfo, MusicDocument, MusicEvent, ScoreBlock, Span } from '../../core/model/schema';
import { deleteMeasures, insertMeasure, selectedEvents, selectedMeasure, setOnSelectedEvents } from '../editor/actions';
import { editorStore, type Selection, useEditor } from '../editor/store';
import { useT } from '../i18n';
import { noteName, useNoteNames } from '../note-names';
import { removeEventChord } from '../chords/actions';
import { SongProperties } from '../lyrics/SongPanels';
import { DiagramsProperties, ProgressionProperties } from '../chords/ChordProperties';
import { displayChordSymbol } from '../../core/theory/chord-symbols';
import { useState } from 'react';
import { soundingMidi } from '../../core/model/pitch';
import { fretFor } from '../../core/theory/fretboard';
import { setStringFret } from '../../core/commands/notes';
import type { Note, Part } from '../../core/model/schema';
import { TuningDialog } from './TuningDialog';
import { startLyrics } from '../score/Toolbar';
import { Choice, CommitField, Toggle } from './fields';

const MAJOR_TONICS = ['Cb', 'Gb', 'Db', 'Ab', 'Eb', 'Bb', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F#', 'C#'];
const MINOR_TONICS = ['Ab', 'Eb', 'Bb', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F#', 'C#', 'G#', 'D#', 'A#'];
const DYNAMICS = ['ppp', 'pp', 'p', 'mp', 'mf', 'f', 'ff', 'fff', 'sfz', 'fp'] as const;
const ARTICULATIONS = ['staccato', 'staccatissimo', 'tenuto', 'accent', 'marcato', 'fermata'] as const;
/** NOT-22, TAB-11: up and down bow; on a fretted instrument the same signs are the pick strokes. */
const STROKES = ['downBow', 'upBow'] as const;
const ORNAMENTS = ['trill', 'mordent', 'turn', 'tremolo1', 'tremolo2', 'tremolo3'] as const;
const STRUMS = ['arpeggio', 'down', 'up'] as const;
/** NOT-23: the signs at the start of a measure, then the jumps at its end. */
const NAVIGATION = [
  'segno',
  'coda',
  'fine',
  'toCoda',
  'daCapo',
  'daCapoAlFine',
  'daCapoAlCoda',
  'dalSegno',
  'dalSegnoAlFine',
  'dalSegnoAlCoda',
] as const;
const CLEFS: Clef[] = ['treble', 'treble8vb', 'bass', 'alto', 'tenor', 'percussion'];
const BEAT_TYPES = [1, 2, 4, 8, 16, 32] as const;
const TEMPO_BEATS: { value: string; duration: Duration }[] = [
  { value: '2', duration: { base: 2, dots: 0 } },
  { value: '2.', duration: { base: 2, dots: 1 } },
  { value: '4', duration: { base: 4, dots: 0 } },
  { value: '4.', duration: { base: 4, dots: 1 } },
  { value: '8', duration: { base: 8, dots: 0 } },
  { value: '8.', duration: { base: 8, dots: 1 } },
];
const durationValue = (d: Duration): string => `${String(d.base)}${'.'.repeat(d.dots)}`;

function useKeyName() {
  const t = useT();
  const names = useNoteNames();
  return (fifths: number, mode: 'major' | 'minor'): string => {
    const tonic = (mode === 'major' ? MAJOR_TONICS : MINOR_TONICS)[fifths + 7] ?? 'C';
    const step = tonic.charAt(0) as 'C';
    const alter = tonic.endsWith('#') ? 1 : tonic.endsWith('b') ? -1 : 0;
    return t('key.name', { tonic: noteName(step, alter, names), mode: t(`key.${mode}`) });
  };
}

function PartSection({ doc, block, partId }: { doc: MusicDocument; block: ScoreBlock; partId: string }) {
  const t = useT();
  const [tuning, setTuningOpen] = useState(false);
  const part = block.parts.find((p) => p.id === partId);
  if (!part) return null;
  const found = doc.instruments.find((i) => i.id === part.instrumentId);
  const fretted = found?.fretted;
  const instrument = fretted ? found : undefined;
  const set = (properties: {
    name?: string;
    shortName?: string;
    view?: Part['view'];
    showTabRhythm?: boolean;
  }): void => {
    editorStore.getState().dispatch(setPartProperties, { blockId: block.id, partId, properties });
  };
  return (
    <fieldset className="properties-section" data-testid="part-properties">
      <legend>{t('properties.part')}</legend>
      <CommitField
        label={t('properties.partName')}
        value={part.name}
        testId="part-name"
        onCommit={(name) => {
          set({ name });
        }}
      />
      <CommitField
        label={t('properties.partShortName')}
        value={part.shortName}
        testId="part-short-name"
        onCommit={(shortName) => {
          set({ shortName });
        }}
      />
      {instrument && fretted && (
        <>
          <Choice
            label={t('properties.view')}
            value={part.view}
            testId="part-view"
            options={(['staff+tab', 'tab', 'staff'] as const).map((v) => ({ value: v, label: t(`view.${v}`) }))}
            onChange={(view) => {
              set({ view });
            }}
          />
          {part.view === 'tab' && (
            <Toggle
              label={t('properties.tabRhythm')}
              checked={part.showTabRhythm}
              testId="tab-rhythm"
              onChange={(showTabRhythm) => {
                set({ showTabRhythm });
              }}
            />
          )}
          <p className="muted" data-testid="tuning-summary">
            {t('properties.tuningSummary', {
              strings: fretted.tuning.length,
              capo: fretted.capo,
            })}
          </p>
          <button
            type="button"
            data-testid="open-tuning"
            onClick={() => {
              setTuningOpen(true);
            }}
          >
            {t('properties.tuning')}
          </button>
          {tuning && (
            <TuningDialog
              doc={doc}
              instrument={instrument}
              onClose={() => {
                setTuningOpen(false);
              }}
            />
          )}
        </>
      )}
    </fieldset>
  );
}

function ScoreSection({ block }: { block: ScoreBlock }) {
  const t = useT();
  const set = (properties: Record<string, unknown>): void => {
    editorStore.getState().dispatch(setBlockProperties, { blockId: block.id, properties });
  };
  return (
    <fieldset className="properties-section">
      <legend>{t('properties.score')}</legend>
      <Toggle
        label={t('properties.concertPitch')}
        checked={block.showConcertPitch}
        testId="concert-pitch"
        onChange={(v) => {
          set({ showConcertPitch: v });
        }}
      />
      <Toggle
        label={t('properties.measureNumbers')}
        checked={block.showMeasureNumbers}
        onChange={(v) => {
          set({ showMeasureNumbers: v });
        }}
      />
    </fieldset>
  );
}

function timeOf(block: ScoreBlock, index: number): NonNullable<MeasureInfo['time']> {
  let time: MeasureInfo['time'];
  for (let m = 0; m <= index; m++) time = block.measures[m]?.time ?? time;
  return time ?? { beats: 4, beatType: 4 };
}

function MeasureSection({ block, index }: { block: ScoreBlock; index: number }) {
  const t = useT();
  const keyName = useKeyName();
  const measure = block.measures[index];
  if (!measure) return null;
  const time = timeOf(block, index);
  const key = keyAt(block, index);
  const length = measureDurations(block.measures)[index] ?? [1, 1];
  const base = { blockId: block.id, measureId: measure.id };
  const attributes = (values: MeasureAttributes): void => {
    editorStore.getState().dispatch(setMeasureAttributes, { ...base, attributes: values });
  };
  const changeTime = (next: {
    beats?: number;
    beatType?: Duration['base'];
    symbol?: 'common' | 'cut' | null;
  }): void => {
    const value: NonNullable<MeasureInfo['time']> = {
      beats: next.beats ?? time.beats,
      beatType: next.beatType ?? time.beatType,
    };
    const symbol = next.symbol === undefined ? time.symbol : next.symbol;
    if (symbol) value.symbol = symbol;
    editorStore.getState().dispatch(setTimeSignature, { ...base, time: value });
  };
  const tempo = measure.tempo;
  type Tempo = NonNullable<MeasureInfo['tempo']>;
  type Metronome = NonNullable<Tempo['metronome']>;
  const DEFAULT_METRONOME: Metronome = { beat: { base: 4, dots: 0 }, bpm: 96 };
  // NOT-15: a text, a metronome or both; a change that would leave neither is not made.
  const setTempo = (next: { text?: string; metronome?: Partial<Metronome> | null }): void => {
    const text = next.text === undefined ? tempo?.text : next.text.trim();
    const metronome =
      next.metronome === null
        ? undefined
        : next.metronome === undefined
          ? tempo?.metronome
          : { ...DEFAULT_METRONOME, ...tempo?.metronome, ...next.metronome };
    if (!text && !metronome) return;
    const value: Tempo = {};
    if (text) value.text = text;
    if (metronome) value.metronome = metronome;
    attributes({ tempo: value });
  };
  const volta = (measure.volta ?? []).join(', ');

  return (
    <fieldset className="properties-section" data-testid="measure-properties">
      <legend>{t('properties.measure', { number: index + 1 })}</legend>
      <div className="button-row">
        <button
          type="button"
          data-testid="insert-measure"
          onClick={() => {
            insertMeasure(false);
          }}
        >
          {t('properties.insertBefore')}
        </button>
        <button
          type="button"
          data-testid="append-measure"
          onClick={() => {
            insertMeasure(true);
          }}
        >
          {t('properties.appendMeasure')}
        </button>
        <button type="button" data-testid="delete-measures" onClick={deleteMeasures}>
          {t('properties.deleteMeasures')}
        </button>
      </div>
      <div className="field-row">
        <CommitField
          label={t('properties.beats')}
          type="number"
          min={1}
          max={32}
          value={String(time.beats)}
          testId="time-beats"
          onCommit={(v) => {
            const beats = Number(v);
            if (Number.isInteger(beats) && beats > 0) changeTime({ beats, symbol: null });
          }}
        />
        <Choice
          label={t('properties.beatType')}
          value={String(time.beatType)}
          testId="time-beat-type"
          options={BEAT_TYPES.map((b) => ({ value: String(b), label: String(b) }))}
          onChange={(v) => {
            changeTime({ beatType: Number(v) as Duration['base'], symbol: null });
          }}
        />
      </div>
      <Choice
        label={t('properties.timeSymbol')}
        value={time.symbol ?? 'none'}
        testId="time-symbol"
        options={[
          { value: 'none', label: t('properties.symbolNone') },
          { value: 'common', label: t('properties.symbolCommon') },
          { value: 'cut', label: t('properties.symbolCut') },
        ]}
        onChange={(v) => {
          if (v === 'none') changeTime({ symbol: null });
          else if (v === 'common') changeTime({ beats: 4, beatType: 4, symbol: 'common' });
          else changeTime({ beats: 2, beatType: 2, symbol: 'cut' });
        }}
      />
      <div className="field-row">
        <Choice
          label={t('properties.key')}
          value={String(key.fifths)}
          testId="key"
          options={Array.from({ length: 15 }, (_, i) => ({ value: String(i - 7), label: keyName(i - 7, key.mode) }))}
          onChange={(v) =>
            editorStore.getState().dispatch(setKey, { ...base, key: { fifths: Number(v), mode: key.mode } })
          }
        />
        <Choice
          label={t('properties.mode')}
          testId="key-mode"
          value={key.mode}
          options={[
            { value: 'major', label: t('key.major') },
            { value: 'minor', label: t('key.minor') },
          ]}
          onChange={(mode) => editorStore.getState().dispatch(setKey, { ...base, key: { fifths: key.fifths, mode } })}
        />
      </div>
      <Toggle
        label={t('properties.pickup')}
        checked={measure.actualDuration !== undefined}
        testId="pickup"
        onChange={(on) =>
          editorStore.getState().dispatch(setPickup, { ...base, actualDuration: on ? [1, time.beatType] : null })
        }
      />
      {measure.actualDuration && (
        <div className="field-row">
          <CommitField
            label={t('properties.pickupLength')}
            type="number"
            min={1}
            value={String(length[0])}
            testId="pickup-count"
            onCommit={(v) =>
              editorStore.getState().dispatch(setPickup, { ...base, actualDuration: [Number(v), length[1]] })
            }
          />
          <Choice
            label={t('properties.pickupUnit')}
            value={String(length[1])}
            options={BEAT_TYPES.map((b) => ({ value: String(b), label: String(b) }))}
            onChange={(v) =>
              editorStore.getState().dispatch(setPickup, { ...base, actualDuration: [length[0], Number(v)] })
            }
          />
        </div>
      )}
      <Toggle
        label={t('properties.tempo')}
        checked={tempo !== undefined}
        testId="tempo"
        onChange={(on) => {
          if (on) setTempo({ metronome: {} });
          else attributes({ tempo: null });
        }}
      />
      {tempo && (
        <>
          <CommitField
            label={t('properties.tempoText')}
            value={tempo.text ?? ''}
            testId="tempo-text"
            onCommit={(text) => {
              setTempo({ text });
            }}
          />
          <Toggle
            label={t('properties.metronome')}
            checked={tempo.metronome !== undefined}
            disabled={tempo.metronome !== undefined && !tempo.text}
            testId="tempo-metronome"
            onChange={(on) => {
              setTempo({ metronome: on ? {} : null });
            }}
          />
          {tempo.metronome && (
            <div className="field-row">
              <Choice
                label={t('properties.tempoBeat')}
                value={durationValue(tempo.metronome.beat)}
                testId="tempo-beat"
                options={TEMPO_BEATS.map((b) => ({
                  value: b.value,
                  label: t(`duration.${String(b.duration.base)}` as 'duration.4') + (b.duration.dots ? ' .' : ''),
                }))}
                onChange={(v) => {
                  setTempo({
                    metronome: { beat: TEMPO_BEATS.find((b) => b.value === v)?.duration ?? { base: 4, dots: 0 } },
                  });
                }}
              />
              <CommitField
                label={t('properties.bpm')}
                type="number"
                min={10}
                max={400}
                value={String(tempo.metronome.bpm)}
                testId="tempo-bpm"
                onCommit={(v) => {
                  const bpm = Number(v);
                  if (bpm > 0 && bpm <= 999) setTempo({ metronome: { bpm } });
                }}
              />
            </div>
          )}
        </>
      )}
      <CommitField
        label={t('properties.rehearsal')}
        value={measure.rehearsalMark ?? ''}
        testId="rehearsal"
        onCommit={(v) => {
          attributes({ rehearsalMark: v.trim() ? v.trim() : null });
        }}
      />
      <div className="check-grid" role="group" aria-label={t('properties.navigation')} data-testid="navigation">
        {NAVIGATION.map((mark) => (
          <Toggle
            key={mark}
            label={t(`navigation.${mark}`)}
            checked={measure.navigation?.includes(mark) ?? false}
            testId={`navigation-${mark}`}
            onChange={(on) => {
              const next = NAVIGATION.filter((m) => (m === mark ? on : (measure.navigation ?? []).includes(m)));
              attributes({ navigation: next.length > 0 ? next : null });
            }}
          />
        ))}
      </div>
      <Toggle
        label={t('properties.repeatStart')}
        checked={measure.repeatStart === true}
        testId="repeat-start"
        onChange={(v) => {
          attributes({ repeatStart: v || null });
        }}
      />
      <Toggle
        label={t('properties.repeatEnd')}
        checked={measure.repeatEnd !== undefined}
        testId="repeat-end"
        onChange={(v) => {
          attributes({ repeatEnd: v ? { times: 2 } : null });
        }}
      />
      {measure.repeatEnd && (
        <CommitField
          label={t('properties.repeatTimes')}
          type="number"
          min={2}
          value={String(measure.repeatEnd.times)}
          testId="repeat-times"
          onCommit={(v) => {
            const times = Number(v);
            if (Number.isInteger(times) && times >= 2) attributes({ repeatEnd: { times } });
          }}
        />
      )}
      <CommitField
        label={t('properties.volta')}
        value={volta}
        testId="volta"
        onCommit={(v) => {
          const numbers = v
            .split(/[\s,.;]+/)
            .filter(Boolean)
            .map(Number)
            .filter((n) => Number.isInteger(n) && n > 0);
          attributes({ volta: numbers.length > 0 ? numbers : null });
        }}
      />
      <Choice
        label={t('properties.barline')}
        value={measure.rightBarline ?? 'normal'}
        testId="barline"
        options={[
          { value: 'normal', label: t('properties.barlineNormal') },
          { value: 'double', label: t('properties.barlineDouble') },
          { value: 'final', label: t('properties.barlineFinal') },
        ]}
        onChange={(v) => {
          attributes({ rightBarline: v === 'normal' ? null : v });
        }}
      />
      <Choice
        label={t('properties.breakAfter')}
        value={measure.breakAfter ?? 'none'}
        testId="break-after"
        options={[
          { value: 'none', label: t('properties.breakNone') },
          { value: 'system', label: t('properties.breakSystem') },
          { value: 'page', label: t('properties.breakPage') },
        ]}
        onChange={(v) => {
          attributes({ breakAfter: v === 'none' ? null : v });
        }}
      />
    </fieldset>
  );
}

function spansOf(block: ScoreBlock, events: MusicEvent[]): Span[] {
  const ids = new Set(events.map((e) => e.id));
  return block.spans.filter((s) => ids.has(s.fromEventId) || ids.has(s.toEventId));
}

function EventSection({ doc, block, selection }: { doc: MusicDocument; block: ScoreBlock; selection: Selection }) {
  const t = useT();
  const names = useNoteNames();
  const verse = useEditor((s) => s.palette.verse);
  const events = selectedEvents(doc, selection);
  const first = events[0];
  if (!first) return null;
  const withNotes = events.filter((e) => e.type === 'notes');
  const articulations = new Set(first.articulations ?? []);
  const singleNoteId =
    selection.kind === 'events' && selection.anchor === selection.focus ? selection.noteId : undefined;
  const note = singleNoteId ? first.notes.find((n) => n.id === singleNoteId) : undefined;
  const location = locateEvent(doc, first.id);
  const fretted = location
    ? doc.instruments.find((i) => i.id === location.part.instrumentId)?.kind === 'fretted'
    : false;
  const clefChange = location?.row.clefChanges.find((c) => c.beforeEventId === first.id)?.clef;
  return (
    <fieldset className="properties-section" data-testid="event-properties">
      <legend>{t(events.length > 1 ? 'properties.events' : 'properties.event', { count: events.length })}</legend>
      <div className="chord-row" data-testid="event-chord">
        <span>{t('properties.chord')}</span>
        <span className="chord-symbol">{first.chord ? displayChordSymbol(first.chord.symbol, names) : '–'}</span>
        <button
          type="button"
          data-testid="event-chord-edit"
          onClick={() => {
            editorStore.getState().openChordDialog({ kind: 'event', eventId: first.id });
          }}
        >
          {first.chord ? t('properties.chordEdit') : t('properties.chordAdd')}
        </button>
        {first.chord && (
          <button
            type="button"
            data-testid="event-chord-remove"
            onClick={() => {
              removeEventChord(first.id);
            }}
          >
            {t('properties.chordRemove')}
          </button>
        )}
      </div>
      <Choice
        label={t('properties.dynamic')}
        value={first.dynamic ?? 'none'}
        testId="dynamic"
        options={[{ value: 'none', label: t('properties.none') }, ...DYNAMICS.map((d) => ({ value: d, label: d }))]}
        onChange={(v) => {
          setOnSelectedEvents({ dynamic: v === 'none' ? null : v });
        }}
      />
      {withNotes.length > 0 && (
        <div className="check-grid" role="group" aria-label={t('properties.articulations')}>
          {ARTICULATIONS.map((a) => (
            <Toggle
              key={a}
              label={t(`articulation.${a}`)}
              checked={articulations.has(a)}
              testId={`articulation-${a}`}
              onChange={(on) => {
                const next = new Set(articulations);
                if (on) next.add(a);
                else next.delete(a);
                setOnSelectedEvents({ articulations: next.size > 0 ? [...next] : null });
              }}
            />
          ))}
          {STROKES.map((a) => (
            <Toggle
              key={a}
              label={t(fretted ? `articulation.pick.${a}` : `articulation.${a}`)}
              checked={articulations.has(a)}
              testId={`articulation-${a}`}
              onChange={(on) => {
                const next = new Set(articulations);
                if (on) next.add(a);
                else next.delete(a);
                setOnSelectedEvents({ articulations: next.size > 0 ? [...next] : null });
              }}
            />
          ))}
        </div>
      )}
      {withNotes.length > 0 && (
        <>
          <Choice
            label={t('properties.ornament')}
            value={first.ornament ?? 'none'}
            testId="ornament"
            options={[
              { value: 'none', label: t('properties.none') },
              ...ORNAMENTS.map((o) => ({ value: o, label: t(`ornament.${o}`) })),
            ]}
            onChange={(v) => {
              setOnSelectedEvents({ ornament: v === 'none' ? null : v });
            }}
          />
          <Choice
            label={t('properties.strum')}
            value={first.strum ?? 'none'}
            testId="strum"
            options={[
              { value: 'none', label: t('properties.none') },
              ...STRUMS.map((s) => ({ value: s, label: t(`strum.${s}`) })),
            ]}
            onChange={(v) => {
              setOnSelectedEvents({ strum: v === 'none' ? null : v });
            }}
          />
        </>
      )}
      <CommitField
        label={t('properties.text')}
        value={first.text?.value ?? ''}
        testId="event-text"
        onCommit={(value) => {
          setOnSelectedEvents({
            text: value.trim() ? { value: value.trim(), placement: first.text?.placement ?? 'above' } : null,
          });
        }}
      />
      {first.text && (
        <Choice
          label={t('properties.textPlacement')}
          value={first.text.placement}
          options={[
            { value: 'above', label: t('properties.above') },
            { value: 'below', label: t('properties.below') },
          ]}
          onChange={(placement) => {
            setOnSelectedEvents({ text: { value: first.text?.value ?? '', placement } });
          }}
        />
      )}
      <Choice
        label={t('properties.clefChange')}
        value={clefChange ?? 'none'}
        testId="clef-change"
        options={[
          { value: 'none', label: t('properties.none') },
          ...CLEFS.map((c) => ({ value: c, label: t(`clef.${c}`) })),
        ]}
        onChange={(v) =>
          editorStore.getState().dispatch(setClefChange, { eventId: first.id, clef: v === 'none' ? null : v })
        }
      />
      {note && (
        <Toggle
          label={t('properties.courtesy')}
          checked={note.accidentalDisplay === 'courtesy'}
          testId="note-courtesy"
          onChange={(on) =>
            editorStore.getState().dispatch(setNoteProperties, {
              noteId: note.id,
              properties: { accidentalDisplay: on ? 'courtesy' : null },
            })
          }
        />
      )}
      {note && location && note.string !== undefined && (
        <NoteTechniques doc={doc} note={note} instrumentId={location.part.instrumentId} />
      )}
      {spansOf(block, events).map((span) => (
        <div key={span.id} className="field-row span-row" data-testid="span-row">
          <Choice
            label={t(`span.${span.kind}` as 'span.slur')}
            value={span.side}
            testId={`span-side-${span.kind}`}
            options={[
              { value: 'auto', label: t('properties.auto') },
              { value: 'above', label: t('properties.above') },
              { value: 'below', label: t('properties.below') },
            ]}
            onChange={(side) =>
              editorStore.getState().dispatch(setSpanSide, { blockId: block.id, spanId: span.id, side })
            }
          />
          <button
            type="button"
            className="icon"
            aria-label={t('properties.removeSpan')}
            title={t('properties.removeSpan')}
            onClick={() => editorStore.getState().dispatch(removeSpan, { blockId: block.id, spanId: span.id })}
          >
            ✕
          </button>
        </div>
      ))}
      {withNotes.length > 0 && (
        <div className="field-row">
          <CommitField
            label={t('properties.verse')}
            type="number"
            min={1}
            max={20}
            value={String(verse)}
            testId="verse"
            onCommit={(v) => {
              const n = Number(v);
              if (Number.isInteger(n) && n >= 1 && n <= 20) editorStore.getState().setPalette({ verse: n });
            }}
          />
          <button type="button" data-testid="edit-lyrics" onClick={startLyrics}>
            {t('properties.writeLyrics')}
          </button>
        </div>
      )}
    </fieldset>
  );
}

const BEND_KINDS = ['bend', 'bendRelease', 'preBend'] as const;
const BEND_AMOUNTS = [1, 2, 3, 4, 6, 8, 12];

/** TAB-8 and TAB-10 for the selected note of a fretted instrument: techniques and the string. */
function NoteTechniques({ doc, note, instrumentId }: { doc: MusicDocument; note: Note; instrumentId: string }) {
  const t = useT();
  const instrument = doc.instruments.find((i) => i.id === instrumentId);
  const fretted = instrument?.fretted;
  if (!instrument || !fretted) return null;
  const set = (properties: Parameters<typeof setNoteProperties>[1]['properties']): void => {
    editorStore.getState().dispatch(setNoteProperties, { noteId: note.id, properties });
  };
  const sounding = soundingMidi(note.pitch, instrument);
  const strings = fretted.tuning
    .map((_, k) => k + 1)
    .filter((string) => string === note.string || fretFor(fretted, string, sounding) !== undefined);
  return (
    <div className="note-techniques" role="group" aria-label={t('toolbar.techniques')}>
      <Choice
        label={t('properties.string')}
        value={String(note.string)}
        testId="note-string"
        options={strings.map((s) => ({
          value: String(s),
          label: t('properties.stringFret', { string: s, fret: fretFor(fretted, s, sounding) ?? note.fret ?? 0 }),
        }))}
        onChange={(v) => {
          const string = Number(v);
          const fret = fretFor(fretted, string, sounding);
          if (fret !== undefined) editorStore.getState().dispatch(setStringFret, { noteId: note.id, string, fret });
        }}
      />
      <div className="check-grid">
        {(['dead', 'ghost', 'vibrato'] as const).map((key) => (
          <Toggle
            key={key}
            label={t(`technique.${key}`)}
            checked={note[key] === true}
            testId={`note-${key}`}
            onChange={(on) => {
              set({ [key]: on ? true : null });
            }}
          />
        ))}
      </div>
      <Choice
        label={t('technique.harmonic')}
        value={note.harmonic ?? 'none'}
        testId="note-harmonic"
        options={[
          { value: 'none', label: t('properties.none') },
          { value: 'natural', label: t('properties.harmonicNatural') },
          { value: 'artificial', label: t('properties.harmonicArtificial') },
        ]}
        onChange={(v) => {
          set({ harmonic: v === 'none' ? null : v });
        }}
      />
      <div className="field-row">
        <Choice
          label={t('technique.bend')}
          value={note.bend?.kind ?? 'none'}
          testId="note-bend"
          options={[
            { value: 'none', label: t('properties.none') },
            ...BEND_KINDS.map((k) => ({ value: k, label: t(`bend.${k}`) })),
          ]}
          onChange={(v) => {
            set({ bend: v === 'none' ? null : { kind: v, quarterTones: note.bend?.quarterTones ?? 4 } });
          }}
        />
        {note.bend && (
          <Choice
            label={t('properties.bendAmount')}
            value={String(note.bend.quarterTones)}
            testId="note-bend-amount"
            options={BEND_AMOUNTS.map((q) => ({
              value: String(q),
              label: t(`bendAmount.${String(q)}` as 'bendAmount.4'),
            }))}
            onChange={(v) => {
              set({ bend: { kind: note.bend?.kind ?? 'bend', quarterTones: Number(v) } });
            }}
          />
        )}
      </div>
    </div>
  );
}

/** The right panel (interface § 2.1): properties of the selected measure, events and part. */
export function Properties({ focusedPart }: { focusedPart: string | null }) {
  const t = useT();
  const doc = useEditor((s) => s.doc);
  const selection = useEditor((s) => s.selection);
  const focus = useEditor((s) => s.blockFocus);
  const song = useEditor((s) => s.lyricsCaret !== null || s.lyricsChord !== null);
  const textCaret = useEditor((s) => s.textCaret);
  const documentChosen = useEditor((s) => s.documentChosen);
  useFailingPanel('properties');
  if (!doc) return <p className="muted">{t('panel.noSelection')}</p>;
  if (song) return <SongProperties doc={doc} />;
  if (documentChosen) return <DocumentProperties doc={doc} />;
  const focused = doc.blocks.find((b) => b.id === (textCaret?.blockId ?? focus?.blockId));
  if (focused?.type === 'text')
    return (
      <div className="properties">
        <TextProperties block={focused} />
      </div>
    );
  if (focused?.type === 'pageBreak') return <p className="muted">{t('text.pageBreak')}</p>;
  if (focused?.type === 'diagrams')
    return (
      <div className="properties">
        <DiagramsProperties doc={doc} block={focused} {...(focus?.itemId ? { itemId: focus.itemId } : {})} />
      </div>
    );
  if (focused?.type === 'progression')
    return (
      <div className="properties">
        <ProgressionProperties block={focused} {...(focus?.itemId ? { itemId: focus.itemId } : {})} />
      </div>
    );
  const target = selectedMeasure(doc, selection);
  const block =
    target?.block ??
    (focused?.type === 'score' ? focused : doc.blocks.find((b): b is ScoreBlock => b.type === 'score'));
  const partId =
    focusedPart ??
    (selection?.kind === 'events'
      ? locateEvent(doc, selection.anchor)?.part.id
      : selection?.kind === 'measures'
        ? selection.partIds[0]
        : undefined);
  const score = block && findScore(doc, block.id);
  if (!score) return <p className="muted">{t('panel.noSelection')}</p>;
  return (
    <div className="properties">
      {selection?.kind === 'events' && <EventSection doc={doc} block={score} selection={selection} />}
      {target ? (
        <MeasureSection block={score} index={target.index} />
      ) : (
        <p className="muted">{t('panel.noSelection')}</p>
      )}
      {partId && <PartSection doc={doc} block={score} partId={partId} />}
      <ScoreSection block={score} />
      <PlaybackSection block={score} />
    </div>
  );
}
