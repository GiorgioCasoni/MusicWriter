import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { EngravedDocument } from '../engraving/types';
import { CROP_MARGIN_MM, type CropBox, cropBoxes } from '../export/crop';
import { MAX_PNG_SIDE, PNG_RESOLUTIONS, PngTooLargeError, type PngResolution, pixelSize } from '../export/png';
import { editorStore } from './editor/store';
import { type ExportScope, previewUrl, rememberedExport, rememberExport, runExport } from './export';
import { cropFrameOf, cropTargetOf } from './export-selection';
import { useT } from './i18n';

interface ExportDialogProps {
  engraved: EngravedDocument;
  name: string;
  currentPage: number;
  onClose: (message?: string) => void;
}

const round = (mm: number): number => Math.round(mm * 10) / 10;

/**
 * The export window (interface § 2.8): format; all pages, one page or the selection (EXP-3); resolution,
 * background and, for the selection, the margin; a preview with the size in millimetres and pixels. The
 * last choices are remembered.
 */
export function ExportDialog({ engraved, name, currentPage, onClose }: ExportDialogProps) {
  const t = useT();
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  const remembered = useMemo(() => rememberedExport(), []);
  // The selection when the window opened: the window is modal, nothing changes it meanwhile.
  const selection = useMemo(() => {
    const editor = editorStore.getState();
    const doc = editor.doc;
    const target = cropTargetOf(doc, editor);
    return doc && target ? { target, frame: cropFrameOf(doc, engraved) } : undefined;
  }, [engraved]);
  const [format, setFormat] = useState<'pdf' | 'png'>(remembered.format);
  const [scope, setScope] = useState<ExportScope>(
    remembered.scope === 'selection' && !selection ? 'all' : remembered.scope,
  );
  const [page, setPage] = useState(currentPage);
  const [dpi, setDpi] = useState<PngResolution>(remembered.dpi);
  const [whiteBackground, setWhiteBackground] = useState(remembered.whiteBackground);
  const [marginMm, setMarginMm] = useState(remembered.marginMm);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [preview, setPreview] = useState<string>();

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  const crop: CropBox[] | undefined =
    scope === 'selection' && selection ? cropBoxes(engraved, selection.target, selection.frame, marginMm) : undefined;
  const shownPage = engraved.pages.find((p) => p.number === (scope === 'one' ? page : 1)) ?? engraved.pages[0];
  const shown: CropBox | undefined =
    crop?.[0] ??
    (shownPage ? { page: shownPage.number, x: 0, y: 0, w: shownPage.widthMm, h: shownPage.heightMm } : undefined);
  const pixels = { width: pixelSize(shown?.w ?? 0, dpi), height: pixelSize(shown?.h ?? 0, dpi) };
  const tooLarge = pixels.width > MAX_PNG_SIDE || pixels.height > MAX_PNG_SIDE;
  const previewKey = shown
    ? `${String(shown.page)} ${String(shown.x)} ${String(shown.y)} ${String(shown.w)} ${String(shown.h)}`
    : '';

  useEffect(() => {
    if (!shown) return undefined;
    let url: string | undefined;
    let live = true;
    void previewUrl(engraved, shown, whiteBackground || format === 'pdf').then((made) => {
      url = made;
      if (live) setPreview(made);
      else URL.revokeObjectURL(made);
    });
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
    // The box is compared by value: a new array of the same boxes keeps the preview.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engraved, previewKey, whiteBackground, format]);

  const submit = async (): Promise<void> => {
    setBusy(true);
    setError(undefined);
    rememberExport({ format, scope, dpi, whiteBackground, marginMm });
    try {
      const result = await runExport(
        engraved,
        {
          format,
          page: scope === 'one' ? page : undefined,
          dpi,
          whiteBackground,
          ...(crop ? { crop } : {}),
        },
        name,
      );
      if (result.status === 'canceled') return;
      if (result.status === 'failed') {
        setError(t(`export.${result.reason}`));
        return;
      }
      const [path = ''] = result.paths;
      onClose(
        result.paths.length > 1
          ? t('export.savedMany', { count: result.paths.length, path })
          : t('export.saved', { path }),
      );
    } catch (failure) {
      setError(
        failure instanceof PngTooLargeError
          ? t('export.tooLarge', { dpi, width: failure.width, height: failure.height })
          : t('export.failed'),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <dialog
      ref={ref}
      className="export-dialog"
      aria-labelledby={`${id}-title`}
      data-testid="export-dialog"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
    >
      <form
        method="dialog"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <h2 id={`${id}-title`}>{t('export.title')}</h2>
        <div className="export-columns">
          <div>
            <fieldset disabled={busy}>
              <legend>{t('export.format')}</legend>
              <label>
                <input
                  type="radio"
                  name="format"
                  value="pdf"
                  checked={format === 'pdf'}
                  onChange={() => {
                    setFormat('pdf');
                  }}
                />
                {t('export.pdf')}
              </label>
              <label>
                <input
                  type="radio"
                  name="format"
                  value="png"
                  checked={format === 'png'}
                  onChange={() => {
                    setFormat('png');
                  }}
                />
                {t('export.png')}
              </label>
            </fieldset>
            <fieldset disabled={busy}>
              <legend>{t('export.pages')}</legend>
              <label>
                <input
                  type="radio"
                  name="scope"
                  value="all"
                  checked={scope === 'all'}
                  onChange={() => {
                    setScope('all');
                  }}
                />
                {t('export.allPages')}
              </label>
              <label>
                <input
                  type="radio"
                  name="scope"
                  value="one"
                  checked={scope === 'one'}
                  onChange={() => {
                    setScope('one');
                  }}
                />
                {t('export.onePage')}
              </label>
              <input
                type="number"
                min={1}
                max={engraved.pages.length}
                value={page}
                aria-label={t('export.onePage')}
                disabled={scope !== 'one'}
                onChange={(event) => {
                  setPage(Math.min(engraved.pages.length, Math.max(1, Number(event.target.value) || 1)));
                }}
              />
              <label>
                <input
                  type="radio"
                  name="scope"
                  value="selection"
                  data-testid="export-selection"
                  checked={scope === 'selection'}
                  disabled={!selection}
                  onChange={() => {
                    setScope('selection');
                  }}
                />
                {t('export.scopeSelection')}
              </label>
              {!selection && <p className="muted">{t('export.noSelection')}</p>}
              {scope === 'selection' && (
                <label className="field">
                  <span>{t('export.margin')}</span>
                  <input
                    type="number"
                    data-testid="export-margin"
                    min={CROP_MARGIN_MM.min}
                    max={CROP_MARGIN_MM.max}
                    step={0.5}
                    value={marginMm}
                    onChange={(event) => {
                      const value = Number(event.target.value);
                      if (Number.isFinite(value))
                        setMarginMm(Math.min(CROP_MARGIN_MM.max, Math.max(CROP_MARGIN_MM.min, value)));
                    }}
                  />
                </label>
              )}
            </fieldset>
            {format === 'png' && (
              <>
                <fieldset disabled={busy}>
                  <legend>{t('export.resolution')}</legend>
                  {PNG_RESOLUTIONS.map((value) => (
                    <label key={value}>
                      <input
                        type="radio"
                        name="dpi"
                        value={value}
                        checked={dpi === value}
                        onChange={() => {
                          setDpi(value);
                        }}
                      />
                      {t('export.dpi', { value })}
                    </label>
                  ))}
                </fieldset>
                <fieldset disabled={busy}>
                  <legend>{t('export.background')}</legend>
                  <label>
                    <input
                      type="radio"
                      name="background"
                      checked={whiteBackground}
                      onChange={() => {
                        setWhiteBackground(true);
                      }}
                    />
                    {t('export.white')}
                  </label>
                  <label>
                    <input
                      type="radio"
                      name="background"
                      checked={!whiteBackground}
                      onChange={() => {
                        setWhiteBackground(false);
                      }}
                    />
                    {t('export.transparent')}
                  </label>
                </fieldset>
              </>
            )}
          </div>
          <figure className="export-preview">
            <figcaption>{t('export.preview')}</figcaption>
            {preview && <img src={preview} alt={t('export.preview')} data-testid="export-preview" />}
          </figure>
        </div>
        <p className="muted" data-testid="export-size">
          {t('export.size', { width: round(shown?.w ?? 0), height: round(shown?.h ?? 0) })}
          {format === 'png' && <> · {t('export.pixels', pixels)}</>}
        </p>
        {crop && crop.length > 1 && <p className="muted">{t('export.selectionPages', { count: crop.length })}</p>}
        {format === 'png' && tooLarge && <p role="alert">{t('export.tooLarge', { dpi, ...pixels })}</p>}
        {error && <p role="alert">{error}</p>}
        {busy && <p aria-live="polite">{t('export.working')}</p>}
        <div className="dialog-buttons">
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              onClose();
            }}
          >
            {t('export.cancel')}
          </button>
          <button type="submit" disabled={busy || (format === 'png' && tooLarge)} data-testid="export-confirm">
            {t('export.confirm')}
          </button>
        </div>
      </form>
    </dialog>
  );
}
