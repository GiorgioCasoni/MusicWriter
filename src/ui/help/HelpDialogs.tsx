/**
 * The Help menu: a quick guide to the app, and the window with the version, the licence of the
 * app and the licences of everything it ships (`third-party.json`, made by `scripts/collect-licenses.ts`).
 */
import { useEffect, useId, useRef, useState } from 'react';
import { useT } from '../i18n';

/** The sections of the quick guide, in order: each has a title and a text in the catalogues. */
export const GUIDE_SECTIONS = [
  'start',
  'write',
  'select',
  'tab',
  'chords',
  'songs',
  'play',
  'export',
  'import',
  'keys',
] as const;

/** A modal dialog opened as soon as it is mounted. */
function useModal(): React.RefObject<HTMLDialogElement | null> {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);
  return ref;
}

export function QuickGuide({ onClose }: { onClose: () => void }) {
  const t = useT();
  const ref = useModal();
  const id = useId();
  return (
    <dialog
      ref={ref}
      className="import-dialog help-dialog"
      aria-labelledby={`${id}-title`}
      data-testid="quick-guide"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <h2 id={`${id}-title`}>{t('guide.title')}</h2>
      <div className="help-body" tabIndex={0} aria-label={t('guide.title')}>
        {GUIDE_SECTIONS.map((section) => (
          <section key={section} data-testid={`guide-${section}`}>
            <h3>{t(`guide.${section}.title`)}</h3>
            <p>{t(`guide.${section}.text`)}</p>
          </section>
        ))}
      </div>
      <div className="dialog-buttons">
        <button type="button" data-testid="guide-close" autoFocus onClick={onClose}>
          {t('guide.close')}
        </button>
      </div>
    </dialog>
  );
}

type ThirdParty = typeof import('./third-party.json');

export function AboutDialog({ onClose }: { onClose: () => void }) {
  const t = useT();
  const ref = useModal();
  const id = useId();
  // The texts are large: they load only when the window opens.
  const [data, setData] = useState<ThirdParty>();
  useEffect(() => {
    let live = true;
    void import('./third-party.json').then((module) => {
      if (live) setData(module.default);
    });
    return () => {
      live = false;
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className="import-dialog help-dialog"
      aria-labelledby={`${id}-title`}
      data-testid="about"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <h2 id={`${id}-title`}>{t('about.title')}</h2>
      <div className="help-body" tabIndex={0} aria-label={t('about.title')}>
        {data && (
          <>
            <p data-testid="about-version">{t('about.version', { name: data.app.name, version: data.app.version })}</p>
            <p>{t('about.license', { license: data.app.license })}</p>
            <p>{t('about.yourWork')}</p>
            <details>
              <summary>{t('about.licenseText')}</summary>
              <pre>{data.app.text}</pre>
            </details>
            <h3>{t('about.thirdParty')}</h3>
            <p>{t('about.thirdPartyIntro')}</p>
            <ul className="help-licenses">
              {data.components.map((c) => (
                <li key={c.name} data-testid="about-component">
                  <details>
                    <summary>
                      {c.name} {c.version} · {c.license}
                    </summary>
                    {'what' in c && c.what && <p>{t(`about.what.${c.what as 'electron' | 'sounds' | 'chords'}`)}</p>}
                    {'source' in c && c.source && <p>{t('about.source', { url: c.source })}</p>}
                    <pre>{c.text}</pre>
                  </details>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
      <div className="dialog-buttons">
        <button type="button" data-testid="about-close" autoFocus onClick={onClose}>
          {t('about.close')}
        </button>
      </div>
    </dialog>
  );
}
