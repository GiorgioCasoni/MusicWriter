import { useEffect, useId, useRef, useState } from 'react';
import { STARTING_POINTS, type StartingPoint } from '../../core/model/starting-points';
import type { RecentFile } from '../../shared/ipc';
import { useT } from '../i18n';

/** The glyph of each starting point: Bravura where it is music (see styles.css), plain text otherwise. */
const GLYPHS: Record<StartingPoint, string> = {
  score: '\uE050',
  tablature: '\uE06D',
  chords: '#',
  song: '¶',
  empty: '□',
};

interface StartChoicesProps {
  onStart: (start: StartingPoint) => void;
  onOpen: () => void;
  onOpenRecent: (path: string) => void;
}

/** The five starting points of DOC-1, Open… and the recent files (DOC-10). */
function StartChoices({ onStart, onOpen, onOpenRecent }: StartChoicesProps) {
  const t = useT();
  const [recent, setRecent] = useState<RecentFile[]>([]);
  useEffect(() => {
    let live = true;
    void window.api.getRecentFiles().then((files) => {
      if (live) setRecent(files);
    });
    return () => {
      live = false;
    };
  }, []);
  return (
    <div className="start">
      <ul className="start-points" aria-label={t('start.points')}>
        {STARTING_POINTS.map((start, i) => (
          <li key={start}>
            <button
              type="button"
              className="start-point"
              data-testid={start === 'score' ? 'new-score' : `start-${start}`}
              // The first choice has the focus: Enter starts a score at once.
              autoFocus={i === 0}
              onClick={() => {
                onStart(start);
              }}
            >
              <span className={`start-glyph start-glyph-${start}`} aria-hidden="true">
                {GLYPHS[start]}
              </span>
              <span className="start-name">{t(`start.${start}`)}</span>
              <span className="start-hint muted">{t(`start.${start}Hint`)}</span>
            </button>
          </li>
        ))}
      </ul>
      <div className="start-files">
        <button type="button" data-testid="start-open" onClick={onOpen}>
          {t('pages.open')}
        </button>
        {recent.length > 0 && (
          <>
            <h3 className="start-recent-title">{t('start.recent')}</h3>
            <ul className="start-recent" data-testid="start-recent">
              {recent.map((file) => (
                <li key={file.path}>
                  <button
                    type="button"
                    className="link"
                    title={file.path}
                    onClick={() => {
                      onOpenRecent(file.path);
                    }}
                  >
                    {file.name}
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  );
}

/** The centre of the window without a document (interface § 2.1). */
export function StartScreen(props: StartChoicesProps) {
  const t = useT();
  return (
    <section className="start-screen" aria-labelledby="start-title" data-testid="start-screen">
      <h2 id="start-title">{t('start.title')}</h2>
      <StartChoices {...props} />
    </section>
  );
}

/** File › New with a document open: the same choices, in a window over the document. */
export function StartDialog(props: StartChoicesProps & { onCancel: () => void }) {
  const t = useT();
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog || dialog.open) return;
    dialog.showModal();
    dialog.querySelector<HTMLButtonElement>('.start-point')?.focus();
  }, []);
  const { onCancel, ...choices } = props;
  return (
    <dialog
      ref={ref}
      className="start-dialog"
      aria-labelledby={`${id}-title`}
      data-testid="start-dialog"
      onCancel={(event) => {
        event.preventDefault();
        onCancel();
      }}
    >
      <h2 id={`${id}-title`}>{t('start.title')}</h2>
      <StartChoices {...choices} />
      <div className="dialog-buttons">
        <button type="button" onClick={onCancel}>
          {t('start.cancel')}
        </button>
      </div>
    </dialog>
  );
}
