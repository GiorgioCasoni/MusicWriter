import { useEffect, useId, useRef, useState } from 'react';
import { CATALOG, INSTRUMENT_KEYS, type InstrumentKey } from '../../core/instruments/catalog';
import type { NewPart } from '../../core/model/new-document';
import { useT } from '../i18n';

interface InstrumentDialogProps {
  /** 'new' starts a document; 'add' adds parts to the current score. */
  purpose: 'new' | 'add';
  onDone: (parts: NewPart[] | null) => void;
}

/**
 * Choice of instruments (NOT-1): the list of the specification, in the order the user picks them.
 * Names are copied into the document in the interface language and can be changed later.
 */
export function InstrumentDialog({ purpose, onDone }: InstrumentDialogProps) {
  const t = useT();
  const id = useId();
  const ref = useRef<HTMLDialogElement>(null);
  const [chosen, setChosen] = useState<InstrumentKey[]>([]);

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  const parts = (): NewPart[] =>
    chosen.map((key) => ({
      entry: CATALOG[key],
      name: t(`instrument.${key}.name`),
      shortName: t(`instrument.${key}.short`),
    }));

  return (
    <dialog
      ref={ref}
      className="instrument-dialog"
      aria-labelledby={`${id}-title`}
      data-testid="instrument-dialog"
      onCancel={(event) => {
        event.preventDefault();
        onDone(null);
      }}
    >
      <h2 id={`${id}-title`}>{t(purpose === 'new' ? 'instruments.newTitle' : 'instruments.addTitle')}</h2>
      <p className="muted">{t('instruments.hint')}</p>
      <ul className="instrument-list">
        {INSTRUMENT_KEYS.map((key) => {
          const position = chosen.indexOf(key);
          return (
            <li key={key}>
              <label>
                <input
                  type="checkbox"
                  data-testid={`instrument-${key}`}
                  checked={position >= 0}
                  onChange={(event) => {
                    setChosen((list) => (event.target.checked ? [...list, key] : list.filter((k) => k !== key)));
                  }}
                />
                {t(`instrument.${key}.name`)}
                {position >= 0 && <span className="muted">{` ${String(position + 1)}`}</span>}
              </label>
            </li>
          );
        })}
      </ul>
      <div className="dialog-buttons">
        <button
          type="button"
          onClick={() => {
            onDone(null);
          }}
        >
          {t('instruments.cancel')}
        </button>
        <button
          type="button"
          data-testid="instruments-confirm"
          disabled={chosen.length === 0}
          onClick={() => {
            onDone(parts());
          }}
        >
          {t(purpose === 'new' ? 'instruments.create' : 'instruments.add')}
        </button>
      </div>
    </dialog>
  );
}
