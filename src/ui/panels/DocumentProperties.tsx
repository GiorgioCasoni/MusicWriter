import { setMeta, setPage } from '../../core/commands/blocks';
import type { MusicDocument } from '../../core/model/schema';
import { editorStore } from '../editor/store';
import { useT } from '../i18n';
import { Choice, CommitField, Toggle } from './fields';

type Meta = MusicDocument['meta'];
type PageSettings = MusicDocument['page'];

const META_FIELDS = ['title', 'subtitle', 'composer', 'lyricist', 'arranger', 'copyright'] as const;

/** Portrait sizes of the named formats, in millimetres: the start of a custom size. */
const NAMED_SIZES = { A4: [210, 297], A5: [148, 210], Letter: [215.9, 279.4] } as const;

const number = (text: string): number | undefined => {
  const value = Number(text.replace(',', '.'));
  return text.trim() !== '' && Number.isFinite(value) ? value : undefined;
};

/**
 * The properties of the document (DOC-3, DOC-4): the header fields, which take no room on
 * the page when empty, and the page settings. Each field changes the document once, when it is left.
 */
export function DocumentProperties({ doc }: { doc: MusicDocument }) {
  const t = useT();
  const { dispatch, setNotice } = editorStore.getState();
  const meta = (patch: Partial<Meta>): void => {
    dispatch(setMeta, { meta: patch });
  };
  const page = (patch: Partial<PageSettings>): void => {
    dispatch(setPage, { page: patch });
  };
  /** A number typed in a field: refused with a message when it is not a number. */
  const numeric = (text: string, apply: (value: number) => void): void => {
    const value = number(text);
    if (value === undefined) setNotice({ reason: { code: 'invalidArguments' } });
    else apply(value);
  };
  const { size } = doc.page;
  const named = typeof size === 'string' ? size : 'custom';
  const margins = doc.page.marginsMm;

  return (
    <div className="properties" data-testid="document-properties">
      <section className="properties-section" aria-label={t('documentProperties.header')}>
        <h3>{t('documentProperties.header')}</h3>
        {META_FIELDS.map((key) => (
          <CommitField
            key={key}
            label={t(`documentProperties.${key}`)}
            value={doc.meta[key]}
            testId={`meta-${key}`}
            onCommit={(value) => {
              meta({ [key]: value });
            }}
          />
        ))}
        <p className="muted">{t('documentProperties.emptyHint')}</p>
      </section>
      <section className="properties-section" aria-label={t('documentProperties.page')}>
        <h3>{t('documentProperties.page')}</h3>
        <Choice
          label={t('documentProperties.size')}
          value={named}
          testId="page-size"
          options={[
            { value: 'A4', label: 'A4' },
            { value: 'A5', label: 'A5' },
            { value: 'Letter', label: 'Letter' },
            { value: 'custom', label: t('documentProperties.custom') },
          ]}
          onChange={(value) => {
            if (value !== 'custom') page({ size: value });
            else if (typeof size === 'string') {
              const [widthMm, heightMm] = NAMED_SIZES[size];
              page({ size: { widthMm, heightMm } });
            }
          }}
        />
        {typeof size !== 'string' && (
          <div className="field-pair">
            <CommitField
              label={t('documentProperties.widthMm')}
              type="number"
              min={50}
              max={1000}
              value={String(size.widthMm)}
              testId="page-width"
              onCommit={(text) => {
                numeric(text, (widthMm) => {
                  page({ size: { ...size, widthMm } });
                });
              }}
            />
            <CommitField
              label={t('documentProperties.heightMm')}
              type="number"
              min={50}
              max={1000}
              value={String(size.heightMm)}
              testId="page-height"
              onCommit={(text) => {
                numeric(text, (heightMm) => {
                  page({ size: { ...size, heightMm } });
                });
              }}
            />
          </div>
        )}
        <Choice
          label={t('documentProperties.orientation')}
          value={doc.page.orientation}
          testId="page-orientation"
          options={[
            { value: 'portrait', label: t('documentProperties.portrait') },
            { value: 'landscape', label: t('documentProperties.landscape') },
          ]}
          onChange={(orientation) => {
            page({ orientation });
          }}
        />
        <fieldset className="field-group">
          <legend>{t('documentProperties.margins')}</legend>
          {(['top', 'right', 'bottom', 'left'] as const).map((side) => (
            <CommitField
              key={side}
              label={t(`documentProperties.${side}`)}
              type="number"
              min={0}
              value={String(margins[side])}
              testId={`margin-${side}`}
              onCommit={(text) => {
                numeric(text, (value) => {
                  page({ marginsMm: { ...margins, [side]: value } });
                });
              }}
            />
          ))}
        </fieldset>
        <CommitField
          label={t('documentProperties.staffSize')}
          type="number"
          min={3}
          max={12}
          value={String(doc.page.staffSizeMm)}
          testId="page-staff-size"
          onCommit={(text) => {
            numeric(text, (staffSizeMm) => {
              page({ staffSizeMm });
            });
          }}
        />
        <CommitField
          label={t('documentProperties.textSize')}
          type="number"
          min={6}
          max={36}
          value={String(doc.page.textSizePt)}
          testId="page-text-size"
          onCommit={(text) => {
            numeric(text, (textSizePt) => {
              page({ textSizePt });
            });
          }}
        />
        <Toggle
          label={t('documentProperties.pageNumbers')}
          checked={doc.page.showPageNumbers}
          testId="page-numbers"
          onChange={(showPageNumbers) => {
            page({ showPageNumbers });
          }}
        />
      </section>
    </div>
  );
}
