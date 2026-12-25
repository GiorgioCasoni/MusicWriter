import { useEffect, useId, useRef } from 'react';
import { type ImportIssue, measureRanges } from '../../import/issues';
import { useT } from '../i18n';

/** A modal dialog opened as soon as it is mounted. */
function useModal(): React.RefObject<HTMLDialogElement | null> {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);
  return ref;
}

/** Long imports show that they are running and can be stopped (interface § 2.10). Esc cancels too. */
export function ImportProgress({ name, onCancel }: { name: string; onCancel: () => void }) {
  const t = useT();
  const ref = useModal();
  const id = useId();
  return (
    <dialog
      ref={ref}
      className="import-dialog"
      aria-labelledby={`${id}-title`}
      data-testid="import-progress"
      onCancel={(event) => {
        event.preventDefault();
        onCancel();
      }}
    >
      <h2 id={`${id}-title`}>{t('import.progress', { name })}</h2>
      <progress aria-label={t('import.progressLabel')} />
      <div className="dialog-buttons">
        <button type="button" data-testid="import-cancel" autoFocus onClick={onCancel}>
          {t('import.cancel')}
        </button>
      </div>
    </dialog>
  );
}

export interface ImportReportData {
  name: string;
  issues: ImportIssue[];
}

/** The report as plain text, for the clipboard. */
export function reportText(report: ImportReportData, t: ReturnType<typeof useT>): string {
  const lines = [t('import.report.title'), t('import.report.intro', { name: report.name }), ''];
  if (report.issues.length === 0) lines.push(t('import.report.clean'));
  for (const group of groups(report.issues)) {
    lines.push(group.part ?? t('import.report.score'));
    for (const issue of group.issues) lines.push(`  ${itemText(issue, t)}`);
  }
  return `${lines.join('\n')}\n`;
}

function itemText(issue: ImportIssue, t: ReturnType<typeof useT>): string {
  const text = t(`import.issue.${issue.code}`);
  if (issue.measures.length === 0) return text;
  return `${text}: ${t('import.report.measures', { count: issue.measures.length, list: measureRanges(issue.measures) })}`;
}

function groups(issues: readonly ImportIssue[]): { part: string | undefined; issues: ImportIssue[] }[] {
  const result: { part: string | undefined; issues: ImportIssue[] }[] = [];
  for (const issue of issues) {
    const last = result[result.length - 1];
    if (last && last.part === issue.part) last.issues.push(issue);
    else result.push({ part: issue.part, issues: [issue] });
  }
  return result;
}

/** GPI-3: what was left out or simplified, by part and measure. */
export function ImportReport({
  report,
  onCopy,
  onClose,
}: {
  report: ImportReportData;
  onCopy: () => void;
  onClose: () => void;
}) {
  const t = useT();
  const ref = useModal();
  const id = useId();
  return (
    <dialog
      ref={ref}
      className="import-dialog import-report"
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-intro`}
      data-testid="import-report"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <h2 id={`${id}-title`}>{t('import.report.title')}</h2>
      <p id={`${id}-intro`}>{t('import.report.intro', { name: report.name })}</p>
      <div className="import-report-list" tabIndex={0} aria-label={t('import.report.title')}>
        {report.issues.length === 0 && <p>{t('import.report.clean')}</p>}
        {groups(report.issues).map((group) => (
          <section key={group.part ?? ''} data-testid="import-report-part">
            <h3>{group.part ?? t('import.report.score')}</h3>
            <ul>
              {group.issues.map((issue) => (
                <li key={issue.code} data-code={issue.code}>
                  {itemText(issue, t)}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <div className="dialog-buttons">
        <button type="button" data-testid="import-report-copy" onClick={onCopy}>
          {t('import.report.copy')}
        </button>
        <button type="button" data-testid="import-report-close" autoFocus onClick={onClose}>
          {t('import.report.close')}
        </button>
      </div>
    </dialog>
  );
}
