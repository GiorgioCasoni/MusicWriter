import { useT } from './i18n';
import { type Zoom, ZOOM_STEPS } from './zoom';

interface ZoomControlProps {
  zoom: Zoom;
  factor: number;
  onChange: (zoom: Zoom) => void;
}

/** Zoom menu of the toolbar (DOC-5): steps from 25% to 400%, fit width, fit page. */
export function ZoomControl({ zoom, factor, onChange }: ZoomControlProps) {
  const t = useT();
  const value = zoom.kind === 'fixed' ? String(zoom.value) : zoom.kind;
  const custom = zoom.kind === 'fixed' && !ZOOM_STEPS.some((s) => Math.abs(s - zoom.value) < 1e-6);
  return (
    <label className="zoom">
      <span className="visually-hidden">{t('zoom.label')}</span>
      <select
        value={value}
        data-testid="zoom"
        aria-label={t('zoom.label')}
        onChange={(event) => {
          const choice = event.target.value;
          if (choice === 'fitWidth' || choice === 'fitPage') onChange({ kind: choice });
          else onChange({ kind: 'fixed', value: Number(choice) });
        }}
      >
        {custom && <option value={value}>{t('zoom.percent', { value: Math.round(factor * 100) })}</option>}
        {ZOOM_STEPS.map((step) => (
          <option key={step} value={String(step)}>
            {t('zoom.percent', { value: Math.round(step * 100) })}
          </option>
        ))}
        <option value="fitWidth">{t('zoom.fitWidth')}</option>
        <option value="fitPage">{t('zoom.fitPage')}</option>
      </select>
    </label>
  );
}
