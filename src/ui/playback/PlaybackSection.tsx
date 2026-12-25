import type { ScoreBlock } from '../../core/model/schema';
import { playedParts } from '../../core/performance/perform';
import { useT } from '../i18n';
import { DEFAULT_MIX, setMix, usePlayback } from './playback';

/**
 * PLY-4: volume, mute and solo of each instrument of the score, in the properties of the score. They are
 * not written in the file: they last as long as the window.
 */
export function PlaybackSection({ block }: { block: ScoreBlock }) {
  const t = useT();
  const mix = usePlayback((s) => s.mix);
  const parts = playedParts(block);
  if (parts.length === 0) return null;
  return (
    <fieldset className="properties-section" data-testid="mixer">
      <legend>{t('playback.mixer')}</legend>
      {parts.map((part) => {
        const level = mix[part.id] ?? DEFAULT_MIX;
        const name = part.name || part.shortName || part.id;
        return (
          <div key={part.id} className="mixer-part" data-testid={`mixer-${part.id}`}>
            <label className="mixer-name">
              <span>{name}</span>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={level.volume}
                aria-label={t('playback.volume', { part: name })}
                aria-valuetext={`${String(level.volume)}%`}
                data-testid={`volume-${part.id}`}
                onChange={(event) => {
                  setMix(part.id, { volume: Number(event.target.value) });
                }}
              />
            </label>
            <label className="field-check">
              <input
                type="checkbox"
                checked={level.muted}
                aria-label={t('playback.muteOf', { part: name })}
                data-testid={`mute-${part.id}`}
                onChange={(event) => {
                  setMix(part.id, { muted: event.target.checked });
                }}
              />
              <span aria-hidden="true">{t('playback.mute')}</span>
            </label>
            <label className="field-check">
              <input
                type="checkbox"
                checked={level.solo}
                aria-label={t('playback.soloOf', { part: name })}
                data-testid={`solo-${part.id}`}
                onChange={(event) => {
                  setMix(part.id, { solo: event.target.checked });
                }}
              />
              <span aria-hidden="true">{t('playback.solo')}</span>
            </label>
          </div>
        );
      })}
    </fieldset>
  );
}
