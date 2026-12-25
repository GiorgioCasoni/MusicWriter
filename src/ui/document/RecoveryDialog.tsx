import { useEffect, useId, useRef, useState } from 'react';
import type { RecoveryEntry } from '../../shared/ipc';
import { useT } from '../i18n';

interface RecoveryDialogProps {
  entry: RecoveryEntry;
  onRestore: () => void;
  onDiscard: () => void;
}

/**
 * DOC-8: a document of a session that ended badly. Restore opens it with its changes
 * unsaved; discarding asks once more, because the copy is then gone for good (rule 3).
 */
export function RecoveryDialog({ entry, onRestore, onDiscard }: RecoveryDialogProps) {
  const t = useT();
  const ref = useRef<HTMLDialogElement>(null);
  const safe = useRef<HTMLButtonElement>(null);
  const id = useId();
  const [confirming, setConfirming] = useState(false);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
    // The safe choice has the focus.
    safe.current?.focus();
  }, []);
  const when = new Date(entry.savedAt).toLocaleString();
  const name = entry.name || t('document.untitled');
  return (
    <dialog
      ref={ref}
      className="recovery-dialog"
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-text`}
      data-testid="recovery-dialog"
      onCancel={(event) => {
        // Esc does not decide for the user.
        event.preventDefault();
      }}
    >
      <h2 id={`${id}-title`}>{t('recovery.title')}</h2>
      <p id={`${id}-text`}>
        {confirming ? t('recovery.confirmDiscard', { name }) : t('recovery.text', { name, when })}
      </p>
      <div className="dialog-buttons">
        {confirming ? (
          <>
            <button
              type="button"
              onClick={() => {
                setConfirming(false);
              }}
            >
              {t('recovery.back')}
            </button>
            <button type="button" data-testid="recovery-discard-confirm" onClick={onDiscard}>
              {t('recovery.discardForGood')}
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              data-testid="recovery-discard"
              onClick={() => {
                setConfirming(true);
              }}
            >
              {t('recovery.discard')}
            </button>
            <button type="button" ref={safe} data-testid="recovery-restore" onClick={onRestore}>
              {t('recovery.restore')}
            </button>
          </>
        )}
      </div>
    </dialog>
  );
}
