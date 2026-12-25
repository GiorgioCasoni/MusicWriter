import { useState } from 'react';
import { useT } from '../i18n';
import { clampSpeed, playPause, setSpeed, SPEED, stop, toggleCountIn, toggleMetronome, usePlayback } from './playback';

/**
 * The playback part of the toolbar (interface § 2.1): play or pause, stop, speed, metronome and count-in.
 * The same commands are in the Play menu, with Space and Shift+Space.
 */
export function PlaybackToolbar() {
  const t = useT();
  const status = usePlayback((s) => s.status);
  const speed = usePlayback((s) => s.speed);
  const metronome = usePlayback((s) => s.metronome);
  const countIn = usePlayback((s) => s.countIn);
  const [typed, setTyped] = useState<string | null>(null);
  const playing = status === 'playing' || status === 'starting';
  const playLabel = `${t(playing ? 'playback.pause' : 'playback.play')} (${t('playback.spaceKey')})`;
  const commit = (): void => {
    if (typed !== null) setSpeed(clampSpeed(Number(typed.replace(',', '.'))));
    setTyped(null);
  };
  return (
    <div className="tool-group" role="group" aria-label={t('playback.label')} data-testid="playback-tools">
      <button
        type="button"
        className={playing ? 'tool tool-on' : 'tool'}
        aria-label={playLabel}
        title={playLabel}
        data-testid="play"
        data-status={status}
        onClick={playPause}
      >
        {playing ? '❚❚' : '▶'}
      </button>
      <button
        type="button"
        className="tool"
        aria-label={`${t('playback.stop')} (${t('playback.stopKey')})`}
        title={`${t('playback.stop')} (${t('playback.stopKey')})`}
        data-testid="stop"
        disabled={status === 'stopped'}
        onClick={stop}
      >
        ■
      </button>
      <label className="tool-field" title={t('playback.speed')}>
        <span className="visually-hidden">{t('playback.speed')}</span>
        <input
          type="number"
          className="speed-input"
          data-testid="speed"
          min={SPEED.min}
          max={SPEED.max}
          step={SPEED.step}
          value={typed ?? String(speed)}
          onChange={(event) => {
            setTyped(event.target.value);
          }}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === 'Enter') commit();
            if (event.key === 'Escape') setTyped(null);
          }}
        />
        <span aria-hidden="true">%</span>
      </label>
      <button
        type="button"
        className={metronome ? 'tool tool-text tool-on' : 'tool tool-text'}
        aria-pressed={metronome}
        title={t('playback.metronome')}
        data-testid="metronome"
        onClick={toggleMetronome}
      >
        {t('playback.metronomeShort')}
      </button>
      <button
        type="button"
        className={countIn ? 'tool tool-text tool-on' : 'tool tool-text'}
        aria-pressed={countIn}
        title={t('playback.countIn')}
        data-testid="count-in"
        onClick={toggleCountIn}
      >
        {t('playback.countInShort')}
      </button>
    </div>
  );
}
