import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  emptyFretted,
  emptyKeyboard,
  type Proposal,
  proposals,
  type ShapeDraft,
  visibleFretsFor,
} from '../../core/chords/library';
import { type PersonalShape, PersonalShapeSchema } from '../../core/chords/personal';
import { shapeIssues } from '../../core/model/invariants';
import type { ChordShape } from '../../core/model/schema';
import { spellMidi } from '../../core/theory/spelling';
import { MAX_STRINGS, MIN_STRINGS, TUNINGS } from '../../core/theory/tunings';
import { type ChordTarget, editorStore, useEditor } from '../editor/store';
import { useT } from '../i18n';
import { pitchName, useNoteNames } from '../note-names';
import {
  applyChord,
  correctionReach,
  type DialogStart,
  dialogStart,
  documentInstruments,
  type InstrumentChoice,
  PRESET_INSTRUMENTS,
  targetOf,
} from './chord-target';
import { FretEditor } from './FretEditor';
import { KeyboardEditor } from './KeyboardEditor';
import { ShapeView } from './ShapeView';

const PAGE_SIZE = 6;
const FINGERS = [null, 1, 2, 3, 4, 'T'] as const;

const withoutId = (shape: ChordShape): ShapeDraft => {
  const copy: Partial<ChordShape> = { ...shape };
  delete copy.id;
  return copy as ShapeDraft;
};

/** The shape without fingering: the dialog leaves it out when «Fingering» is off. */
const withoutFingers = (shape: ShapeDraft): ShapeDraft => {
  if (shape.kind !== 'fretted') return shape;
  const copy = { ...shape };
  delete copy.fingers;
  return copy;
};

function emptyFor(choice: InstrumentChoice, symbol: string): ShapeDraft {
  const target = targetOf(choice);
  return target.kind === 'keyboard' ? emptyKeyboard(symbol) : emptyFretted(symbol, target.tuning);
}

const same = (a: ShapeDraft, b: ShapeDraft): boolean =>
  JSON.stringify({ ...a, symbol: '' }) === JSON.stringify({ ...b, symbol: '' });

/** The chord dialog of interface § 2.5: name, proposals, editable grid, personal positions. */
export function ChordDialog({ target }: { target: ChordTarget }) {
  const doc = useEditor((s) => s.doc);
  const start = useMemo(() => (doc ? dialogStart(doc, target) : undefined), [doc, target]);
  if (!doc || !start) return null;
  return <ChordDialogBody target={target} start={start} />;
}

function ChordDialogBody({ target, start }: { target: ChordTarget; start: DialogStart }) {
  const t = useT();
  const id = useId();
  const names = useNoteNames();
  const doc = useEditor((s) => s.doc);
  const ref = useRef<HTMLDialogElement>(null);
  const [symbol, setSymbol] = useState(start.symbol);
  const [choice, setChoice] = useState<InstrumentChoice>(start.choice);
  const [draft, setDraft] = useState<ShapeDraft>(() =>
    start.shape ? withoutId(start.shape) : emptyFor(start.choice, start.symbol),
  );
  /** The library proposes and never preselects: Insert waits for a choice or a drawing (CHD-6). */
  const [chosen, setChosen] = useState(start.shape !== undefined);
  const [fingering, setFingering] = useState(start.shape?.kind === 'fretted' && start.shape.fingers !== undefined);
  const [personal, setPersonal] = useState<PersonalShape[]>([]);
  const [page, setPage] = useState(0);
  const close = (): void => {
    editorStore.getState().openChordDialog(null);
  };

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  const keep = (list: unknown[]): PersonalShape[] =>
    list.flatMap((entry) => {
      const parsed = PersonalShapeSchema.safeParse(entry);
      return parsed.success ? [parsed.data] : [];
    });
  useEffect(() => {
    let live = true;
    void window.api.getPersonalShapes().then((list) => {
      if (live) setPersonal(keep(list));
    });
    return () => {
      live = false;
    };
  }, []);

  const shapeTarget = targetOf(choice);
  const offered: Proposal[] = useMemo(
    () =>
      symbol.trim()
        ? proposals(
            symbol.trim(),
            shapeTarget,
            personal.map((p) => p.shape),
          )
        : [],
    // shapeTarget is derived from choice.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [symbol, choice, personal],
  );
  const own = offered.filter((p) => p.source === 'personal');
  const library = offered.filter((p) => p.source === 'library');
  const pages = Math.max(1, Math.ceil(library.length / PAGE_SIZE));
  const shownPage = Math.min(page, pages - 1);
  const visible = library.slice(shownPage * PAGE_SIZE, (shownPage + 1) * PAGE_SIZE);

  if (!doc) return null;
  const finalDraft: ShapeDraft = { ...(fingering ? draft : withoutFingers(draft)), symbol: symbol.trim() };
  const issues = shapeIssues({ ...finalDraft, id: 'check' });
  const empty = finalDraft.kind === 'keyboard' ? finalDraft.notes.length === 0 : false;
  const canInsert = chosen && symbol.trim() !== '' && issues.length === 0 && !empty;
  const reach = correctionReach(doc, start, symbol);

  const edit = (next: ShapeDraft): void => {
    setDraft(next);
    setChosen(true);
  };
  const choose = (proposal: Proposal): void => {
    setDraft({ ...proposal.shape });
    setFingering(proposal.shape.kind === 'fretted' && proposal.shape.fingers !== undefined);
    setChosen(true);
  };
  const changeChoice = (next: InstrumentChoice): void => {
    setChoice(next);
    setDraft(emptyFor(next, symbol));
    setChosen(false);
    setPage(0);
  };
  const confirm = (shape: ShapeDraft | null): void => {
    if (applyChord(target, start, { symbol, shape: shape && { ...shape, symbol: symbol.trim() }, choice })) close();
  };

  const instruments = documentInstruments(doc);
  const choices: { value: string; label: string; choice: InstrumentChoice }[] = [
    ...instruments.map((c) => ({ value: c.key, label: 'name' in c ? c.name : '', choice: c })),
    ...PRESET_INSTRUMENTS.map((preset) => ({
      value: `preset:${preset}`,
      label: t(`tuning.name.${preset}`),
      choice: { key: `preset:${preset}` as const, preset },
    })),
    {
      value: 'custom',
      label: t('chord.customTuning'),
      choice: { key: 'custom', tuning: choice.key === 'custom' ? choice.tuning : [...TUNINGS.standard] },
    },
    { value: 'keyboard', label: t('chord.keyboard'), choice: { key: 'keyboard' } },
  ];

  const thumb = (proposal: Proposal, index: number, kind: 'personal' | 'library', entry?: PersonalShape) => (
    <span className="proposal" key={`${kind}-${String(index)}`}>
      <button
        type="button"
        className="proposal-button"
        data-testid={`proposal-${kind}-${String(index)}`}
        aria-pressed={chosen && same(proposal.shape, draft)}
        aria-label={t('chord.proposal', { index: index + 1 })}
        onClick={() => {
          choose(proposal);
        }}
      >
        <ShapeView shape={{ ...proposal.shape, symbol: '' }} />
      </button>
      {entry && (
        <button
          type="button"
          className="icon"
          data-testid={`proposal-remove-${String(index)}`}
          aria-label={t('chord.removePersonal')}
          title={t('chord.removePersonal')}
          onClick={() => {
            void window.api.removePersonalShape(entry.id).then((list) => {
              setPersonal(keep(list));
            });
          }}
        >
          ✕
        </button>
      )}
    </span>
  );

  return (
    <dialog
      ref={ref}
      className="instrument-dialog chord-dialog"
      aria-labelledby={`${id}-title`}
      data-testid="chord-dialog"
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
    >
      <h2 id={`${id}-title`}>{t('chord.title')}</h2>
      <div className="chord-head">
        <label className="field">
          <span>{t('chord.name')}</span>
          <input
            data-testid="chord-symbol"
            value={symbol}
            autoFocus
            onChange={(event) => {
              setSymbol(event.target.value);
              setPage(0);
            }}
          />
        </label>
        <label className="field">
          <span>{t('chord.instrument')}</span>
          <select
            data-testid="chord-instrument"
            value={choice.key}
            onChange={(event) => {
              const next = choices.find((c) => c.value === event.target.value);
              if (next) changeChoice(next.choice);
            }}
          >
            {choices.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      {choice.key === 'custom' && (
        <fieldset className="tuning-strings">
          <legend>{t('tuning.strings', { count: choice.tuning.length })}</legend>
          {choice.tuning.map((midi, index) => (
            <label className="field" key={index}>
              <span>{t('tuning.string', { string: index + 1 })}</span>
              <select
                data-testid={`chord-tuning-${String(index + 1)}`}
                value={midi}
                onChange={(event) => {
                  const tuning = choice.tuning.map((v, k) => (k === index ? Number(event.target.value) : v));
                  changeChoice({ key: 'custom', tuning });
                }}
              >
                {Array.from({ length: 85 }, (_, k) => 96 - k).map((m) => (
                  <option key={m} value={m}>
                    {pitchName(spellMidi(m, 0), names)}
                  </option>
                ))}
              </select>
            </label>
          ))}
          <div className="button-row">
            <button
              type="button"
              disabled={choice.tuning.length >= MAX_STRINGS}
              onClick={() => {
                changeChoice({ key: 'custom', tuning: [...choice.tuning, (choice.tuning.at(-1) ?? 45) - 5] });
              }}
            >
              {t('tuning.addString')}
            </button>
            <button
              type="button"
              disabled={choice.tuning.length <= MIN_STRINGS}
              onClick={() => {
                changeChoice({ key: 'custom', tuning: choice.tuning.slice(0, -1) });
              }}
            >
              {t('tuning.removeString')}
            </button>
          </div>
        </fieldset>
      )}

      <div className="proposals" data-testid="chord-proposals">
        <div className="proposal-row">
          <span className="proposal-label">{t('chord.mine')}</span>
          {own.length === 0 ? (
            <span className="muted">{t('chord.noneMine')}</span>
          ) : (
            own.map((p, i) =>
              thumb(
                p,
                i,
                'personal',
                personal.find((e) => same(e.shape, p.shape)),
              ),
            )
          )}
        </div>
        <div className="proposal-row">
          <span className="proposal-label">{t('chord.library')}</span>
          {library.length === 0 ? (
            <span className="muted" data-testid="chord-no-library">
              {symbol.trim() ? t('chord.noneLibrary') : t('chord.typeName')}
            </span>
          ) : (
            <>
              {visible.map((p, i) => thumb(p, shownPage * PAGE_SIZE + i, 'library'))}
              <span className="pager">
                <button
                  type="button"
                  className="icon"
                  data-testid="chord-page-prev"
                  aria-label={t('chord.previous')}
                  disabled={shownPage === 0}
                  onClick={() => {
                    setPage(shownPage - 1);
                  }}
                >
                  ‹
                </button>
                <span data-testid="chord-page">{`${String(shownPage + 1)}/${String(pages)}`}</span>
                <button
                  type="button"
                  className="icon"
                  data-testid="chord-page-next"
                  aria-label={t('chord.next')}
                  disabled={shownPage >= pages - 1}
                  onClick={() => {
                    setPage(shownPage + 1);
                  }}
                >
                  ›
                </button>
              </span>
            </>
          )}
        </div>
      </div>

      <div className="chord-editor">
        {draft.kind === 'fretted' ? (
          <>
            <FretEditor draft={draft} onChange={edit} />
            <div className="chord-editor-side">
              <label className="field">
                <span>{t('chord.firstFret')}</span>
                <input
                  type="number"
                  min={1}
                  max={24}
                  data-testid="chord-first-fret"
                  value={draft.firstFret}
                  onChange={(event) => {
                    const firstFret = Math.min(24, Math.max(1, Number(event.target.value) || 1));
                    edit({ ...draft, firstFret });
                  }}
                />
              </label>
              <label className="field">
                <span>{t('chord.visibleFrets')}</span>
                <input
                  type="number"
                  min={3}
                  max={12}
                  data-testid="chord-visible-frets"
                  value={draft.visibleFrets}
                  onChange={(event) => {
                    const visibleFrets = Math.min(12, Math.max(3, Number(event.target.value) || 4));
                    edit({ ...draft, visibleFrets });
                  }}
                />
              </label>
              <button
                type="button"
                onClick={() => {
                  edit({ ...draft, visibleFrets: visibleFretsFor(draft.frets, draft.firstFret) });
                }}
              >
                {t('chord.fitFrets')}
              </button>
              <label className="field field-check">
                <input
                  type="checkbox"
                  data-testid="chord-fingering"
                  checked={fingering}
                  onChange={(event) => {
                    setFingering(event.target.checked);
                    if (event.target.checked && !draft.fingers)
                      edit({ ...draft, fingers: draft.frets.map(() => null) });
                  }}
                />
                <span>{t('chord.fingering')}</span>
              </label>
            </div>
          </>
        ) : (
          <div>
            <KeyboardEditor draft={draft} onChange={edit} />
            <div className="button-row">
              <label className="field">
                <span>{t('chord.firstOctave')}</span>
                <input
                  type="number"
                  min={0}
                  max={7}
                  data-testid="chord-first-octave"
                  value={draft.firstOctave}
                  onChange={(event) => {
                    edit({ ...draft, firstOctave: Math.min(7, Math.max(0, Number(event.target.value) || 0)) });
                  }}
                />
              </label>
              <label className="field">
                <span>{t('chord.octaves')}</span>
                <input
                  type="number"
                  min={1}
                  max={4}
                  data-testid="chord-octaves"
                  value={draft.octaves}
                  onChange={(event) => {
                    edit({ ...draft, octaves: Math.min(4, Math.max(1, Number(event.target.value) || 1)) });
                  }}
                />
              </label>
            </div>
          </div>
        )}
      </div>
      {draft.kind === 'fretted' && fingering && (
        <div className="fingers" role="group" aria-label={t('chord.fingering')}>
          {draft.frets.map((_, index) => {
            const string = draft.frets.length - index;
            const value = draft.fingers?.[string - 1] ?? null;
            return (
              <select
                key={string}
                data-testid={`chord-finger-${String(string)}`}
                aria-label={t('chord.fingerOf', { string })}
                value={value === null ? '' : String(value)}
                onChange={(event) => {
                  const raw = event.target.value;
                  const finger = FINGERS.find((f) => String(f) === raw) ?? null;
                  const fingers = (draft.fingers ?? draft.frets.map(() => null)).map((f, k) =>
                    k === string - 1 ? finger : f,
                  );
                  edit({ ...draft, fingers });
                }}
              >
                {FINGERS.map((f) => (
                  <option key={String(f)} value={f === null ? '' : String(f)}>
                    {f === null ? '–' : String(f)}
                  </option>
                ))}
              </select>
            );
          })}
        </div>
      )}
      {chosen && issues.length > 0 && (
        <p role="alert" data-testid="chord-invalid">
          {t('chord.outside')}
        </p>
      )}
      {reach > 1 && (
        <p className="muted" data-testid="chord-used-in">
          {t('chord.usedIn', { count: reach })}
        </p>
      )}
      <div className="dialog-buttons">
        <button
          type="button"
          data-testid="chord-save-personal"
          disabled={!canInsert}
          onClick={() => {
            void window.api.addPersonalShape({ ...finalDraft, symbol: symbol.trim() }).then((list) => {
              setPersonal(keep(list));
            });
          }}
        >
          {t('chord.savePersonal')}
        </button>
        <span className="spacer" />
        {start.nameOnlyAllowed && (
          <button
            type="button"
            data-testid="chord-name-only"
            disabled={symbol.trim() === ''}
            onClick={() => {
              confirm(null);
            }}
          >
            {t('chord.nameOnly')}
          </button>
        )}
        <button type="button" data-testid="chord-cancel" onClick={close}>
          {t('chord.cancel')}
        </button>
        <button
          type="button"
          data-testid="chord-insert"
          disabled={!canInsert}
          onClick={() => {
            confirm(finalDraft);
          }}
        >
          {t('chord.insert')}
        </button>
      </div>
    </dialog>
  );
}
