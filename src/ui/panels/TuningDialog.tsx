import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { planRetune, type RetuneMode, setTuning } from '../../core/commands/fretted';
import type { Instrument, MusicDocument, Pitch } from '../../core/model/schema';
import { spellMidi } from '../../core/theory/spelling';
import { MAX_STRINGS, MIN_STRINGS, TUNINGS, type TuningKey, tuningName, tuningsFor } from '../../core/theory/tunings';
import { editorStore } from '../editor/store';
import { useT } from '../i18n';
import { pitchName, useNoteNames } from '../note-names';

/** Open-string pitches offered for a custom tuning: from C0 to C7. */
const LOWEST = 12;
const HIGHEST = 96;

function usePitchName() {
  const names = useNoteNames();
  return (p: Pitch): string => pitchName(p, names);
}

interface TuningDialogProps {
  doc: MusicDocument;
  instrument: Instrument;
  onClose: () => void;
}

/**
 * TAB-6, TAB-7: tuning and capo of a fretted instrument. Before anything changes the user chooses whether
 * the frets or the sounds stay, and sees the notes that could no longer be played.
 */
export function TuningDialog({ doc, instrument, onClose }: TuningDialogProps) {
  const t = useT();
  const id = useId();
  const pitchName = usePitchName();
  const ref = useRef<HTMLDialogElement>(null);
  const fretted = instrument.fretted;
  const [tuning, setTuningState] = useState<number[]>(() => [...(fretted?.tuning ?? [])]);
  const [capo, setCapo] = useState(fretted?.capo ?? 0);
  const [mode, setMode] = useState<RetuneMode>('keepSounds');

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  const plan = useMemo(() => {
    try {
      return planRetune(doc, instrument.id, { tuning, capo }, mode);
    } catch {
      return undefined;
    }
  }, [doc, instrument.id, tuning, capo, mode]);

  if (!fretted) return null;
  const named = tuningName(tuning);
  const presets = tuningsFor(tuning.length);
  const unchanged = capo === fretted.capo && tuning.join() === fretted.tuning.join();
  const parts = doc.blocks.flatMap((b) =>
    b.type === 'score' ? b.parts.filter((p) => p.instrumentId === instrument.id) : [],
  );
  const partName = (partId: string): string => parts.find((p) => p.id === partId)?.name ?? '';
  const sounding = (midi: number): string => pitchName(spellMidi(midi, 0));

  return (
    <dialog
      ref={ref}
      className="instrument-dialog tuning-dialog"
      aria-labelledby={`${id}-title`}
      data-testid="tuning-dialog"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <h2 id={`${id}-title`}>{t('tuning.title', { name: instrument.name })}</h2>
      <label className="field">
        <span>{t('tuning.preset')}</span>
        <select
          data-testid="tuning-preset"
          value={named ?? 'custom'}
          onChange={(event) => {
            const key = event.target.value as TuningKey | 'custom';
            if (key !== 'custom') setTuningState([...TUNINGS[key]]);
          }}
        >
          {presets.map((key) => (
            <option key={key} value={key}>
              {t(`tuning.name.${key}`)}
            </option>
          ))}
          <option value="custom">{t('tuning.custom')}</option>
        </select>
      </label>
      <fieldset className="tuning-strings">
        <legend>{t('tuning.strings', { count: tuning.length })}</legend>
        {tuning.map((midi, index) => (
          <label className="field" key={index}>
            <span>{t('tuning.string', { string: index + 1 })}</span>
            <select
              data-testid={`tuning-string-${String(index + 1)}`}
              value={midi}
              onChange={(event) => {
                const value = Number(event.target.value);
                setTuningState((list) => list.map((v, k) => (k === index ? value : v)));
              }}
            >
              {Array.from({ length: HIGHEST - LOWEST + 1 }, (_, k) => HIGHEST - k).map((m) => (
                <option key={m} value={m}>
                  {sounding(m)}
                </option>
              ))}
            </select>
          </label>
        ))}
        <div className="button-row">
          <button
            type="button"
            data-testid="tuning-add-string"
            disabled={tuning.length >= MAX_STRINGS}
            onClick={() => {
              setTuningState((list) => [...list, Math.max(LOWEST, (list.at(-1) ?? 40) - 5)]);
            }}
          >
            {t('tuning.addString')}
          </button>
          <button
            type="button"
            data-testid="tuning-remove-string"
            disabled={tuning.length <= MIN_STRINGS}
            onClick={() => {
              setTuningState((list) => list.slice(0, -1));
            }}
          >
            {t('tuning.removeString')}
          </button>
        </div>
      </fieldset>
      <label className="field">
        <span>{t('tuning.capo')}</span>
        <select
          data-testid="tuning-capo"
          value={capo}
          onChange={(event) => {
            setCapo(Number(event.target.value));
          }}
        >
          {Array.from({ length: Math.min(12, fretted.frets - 1) + 1 }, (_, k) => (
            <option key={k} value={k}>
              {k === 0 ? t('tuning.noCapo') : t('tuning.capoAt', { fret: k })}
            </option>
          ))}
        </select>
      </label>
      <fieldset role="radiogroup" aria-label={t('tuning.keep')}>
        <legend>{t('tuning.keep')}</legend>
        {(['keepSounds', 'keepFrets'] as const).map((value) => (
          <label className="field field-check" key={value}>
            <input
              type="radio"
              name={`${id}-mode`}
              data-testid={`tuning-${value}`}
              checked={mode === value}
              onChange={() => {
                setMode(value);
              }}
            />
            <span>{t(`tuning.${value}`)}</span>
          </label>
        ))}
      </fieldset>
      {parts.length > 1 && <p className="muted">{t('tuning.allParts', { count: parts.length })}</p>}
      {plan && plan.unplayable.length > 0 && (
        <div className="tuning-report" role="alert" data-testid="tuning-unplayable">
          <p>{t('tuning.unplayable', { count: plan.unplayable.length })}</p>
          <ul>
            {plan.unplayable.map((u) => (
              <li key={u.noteId}>
                {t('tuning.unplayableNote', {
                  part: partName(u.partId),
                  measure: u.measureIndex + 1,
                  string: u.string,
                  fret: u.fret,
                  pitch: pitchName(u.pitch),
                })}
              </li>
            ))}
          </ul>
        </div>
      )}
      {plan && plan.lostSpans.length > 0 && (
        <p className="tuning-report" role="alert" data-testid="tuning-lost-spans">
          {t('tuning.lostSpans', { count: plan.lostSpans.length })}
        </p>
      )}
      {!plan && <p role="alert">{t('tuning.invalid')}</p>}
      <div className="dialog-buttons">
        <button type="button" onClick={onClose}>
          {t('tuning.cancel')}
        </button>
        <button
          type="button"
          data-testid="tuning-confirm"
          disabled={!plan || unchanged}
          onClick={() => {
            if (
              editorStore
                .getState()
                .dispatch(setTuning, { instrumentId: instrument.id, change: { tuning, capo }, mode })
            )
              onClose();
          }}
        >
          {plan && plan.unplayable.length > 0
            ? t('tuning.applyRemoving', { count: plan.unplayable.length })
            : t('tuning.apply')}
        </button>
      </div>
    </dialog>
  );
}
