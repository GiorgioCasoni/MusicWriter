import type { Duration } from '../../core/model/schema';
import { chooseDuration, spanOnSelection, tie, toggleDot } from '../editor/actions';
import { editorStore, useEditor } from '../editor/store';
import { canRedo, canUndo } from '../../core/history/history';
import { useT } from '../i18n';
import { TECHNIQUE_KEYS, technique, type TabTechnique } from '../editor/tab-actions';
import { ACCIDENTAL_GLYPHS, DOT_GLYPH, NOTE_GLYPHS, REST_GLYPHS } from './glyphs';

const BASES: Duration['base'][] = [1, 2, 4, 8, 16, 32, 64];
const ACCIDENTALS = [-2, -1, 0, 1, 2] as const;
/** NOT-7: 2 to 13 notes, each in the time of the usual number of the same value. */
/** What each technique button shows: the sign written on the tablature, or close to it. */
const TECHNIQUE_LABELS: Record<TabTechnique, string> = {
  hammerPull: 'H/P',
  slide: '/',
  bend: '↗',
  vibrato: '~',
  palmMute: 'P.M.',
  dead: 'X',
  letRing: 'L.R.',
  ghost: '( )',
  harmonic: '◇',
};

/** TAB-8: the techniques, shown while the tablature cursor is on (interface § 2.4.5). */
function TechniqueTools() {
  const t = useT();
  const cursor = useEditor((s) => s.tabCursor);
  if (!cursor) return null;
  return (
    <div className="tool-group" role="group" aria-label={t('toolbar.techniques')} data-testid="techniques">
      {Object.entries(TECHNIQUE_KEYS).map(([key, kind]) => {
        const label = `${t(`technique.${kind}`)} (${key.toUpperCase()})`;
        return (
          <button
            key={kind}
            type="button"
            className="tool tool-text"
            data-testid={`technique-${kind}`}
            aria-label={label}
            title={label}
            onClick={() => {
              technique(kind);
            }}
          >
            {TECHNIQUE_LABELS[kind]}
          </button>
        );
      })}
    </div>
  );
}

const RATIOS = ['2:3', '3:2', '4:3', '5:4', '6:4', '7:4', '8:6', '9:8', '10:8', '11:8', '12:8', '13:8'];

/** Opens the syllable editor on the selected event (NOT-16). */
const GRACE_KINDS = ['acciaccatura', 'appoggiatura'] as const;
/** SMuFL graceNoteAcciaccaturaStemUp and graceNoteAppoggiaturaStemUp, drawn with Bravura. */
const GRACE_GLYPHS: Record<(typeof GRACE_KINDS)[number], string> = { acciaccatura: '\uE560', appoggiatura: '\uE562' };

export function startLyrics(): void {
  const editor = editorStore.getState();
  const selection = editor.selection;
  if (selection?.kind !== 'events') {
    editor.setNotice({ key: 'notice.selectNote' });
    return;
  }
  editor.setMode('select');
  editor.setLyricsEvent(selection.anchor);
}

/**
 * The score part of the toolbar (interface § 2.1, § 2.2): undo and redo, the two modes, durations, dot,
 * rest, accidentals, tuplet, voice, and the marks that apply to the selection.
 */
export function ScoreToolbar() {
  const t = useT();
  const mode = useEditor((s) => s.mode);
  const palette = useEditor((s) => s.palette);
  const history = useEditor((s) => s.history);
  const { setMode, setPalette, undo, redo } = editorStore.getState();
  const toggle = (pressed: boolean) => ({ 'aria-pressed': pressed, className: pressed ? 'tool tool-on' : 'tool' });

  return (
    <div className="score-toolbar" role="toolbar" aria-label={t('toolbar.label')}>
      <div className="tool-group">
        <button
          type="button"
          className="tool"
          data-testid="undo"
          aria-label={t('toolbar.undo')}
          title={t('toolbar.undo')}
          disabled={!canUndo(history)}
          onClick={() => undo()}
        >
          ↶
        </button>
        <button
          type="button"
          className="tool"
          data-testid="redo"
          aria-label={t('toolbar.redo')}
          title={t('toolbar.redo')}
          disabled={!canRedo(history)}
          onClick={() => redo()}
        >
          ↷
        </button>
      </div>
      <div className="tool-group" role="radiogroup" aria-label={t('toolbar.mode')}>
        <button
          type="button"
          role="radio"
          aria-checked={mode === 'select'}
          className={mode === 'select' ? 'tool tool-on tool-text' : 'tool tool-text'}
          data-testid="mode-select"
          onClick={() => {
            setMode('select');
          }}
          title={t('toolbar.selectHint')}
        >
          {t('toolbar.select')}
        </button>
        <button
          type="button"
          role="radio"
          aria-checked={mode === 'write'}
          className={mode === 'write' ? 'tool tool-on tool-text' : 'tool tool-text'}
          data-testid="mode-write"
          onClick={() => {
            setMode('write');
          }}
          title={t('toolbar.writeHint')}
        >
          {t('toolbar.write')}
        </button>
      </div>
      <div className="tool-group" aria-label={t('toolbar.durations')} role="group">
        {BASES.map((base) => (
          <button
            key={base}
            type="button"
            {...toggle(palette.duration.base === base)}
            data-testid={`duration-${String(base)}`}
            aria-label={t(`duration.${String(base)}` as 'duration.4')}
            title={t(`duration.${String(base)}` as 'duration.4')}
            onClick={() => {
              chooseDuration({ base, dots: palette.duration.dots });
            }}
          >
            <span className="glyph">{palette.rest ? REST_GLYPHS[base] : NOTE_GLYPHS[base]}</span>
          </button>
        ))}
        <button
          type="button"
          {...toggle(palette.duration.dots === 1)}
          data-testid="dot"
          aria-label={t('toolbar.dot')}
          title={t('toolbar.dot')}
          onClick={() => {
            toggleDot(1);
          }}
        >
          <span className="glyph">{DOT_GLYPH}</span>
        </button>
        <button
          type="button"
          {...toggle(palette.duration.dots === 2)}
          data-testid="dot-2"
          aria-label={t('toolbar.doubleDot')}
          title={t('toolbar.doubleDot')}
          onClick={() => {
            toggleDot(2);
          }}
        >
          <span className="glyph">{DOT_GLYPH + DOT_GLYPH}</span>
        </button>
        <button
          type="button"
          {...toggle(palette.rest)}
          data-testid="rest"
          aria-label={t('toolbar.rest')}
          title={t('toolbar.rest')}
          onClick={() => {
            setPalette({ rest: !palette.rest });
          }}
        >
          <span className="glyph">{REST_GLYPHS[4]}</span>
        </button>
      </div>
      <div className="tool-group" role="group" aria-label={t('toolbar.accidentals')}>
        {ACCIDENTALS.map((alter) => (
          <button
            key={alter}
            type="button"
            {...toggle(palette.accidental === alter)}
            data-testid={`accidental-${String(alter)}`}
            aria-label={t(`accidental.${String(alter)}` as 'accidental.0')}
            title={t(`accidental.${String(alter)}` as 'accidental.0')}
            onClick={() => {
              setPalette({ accidental: palette.accidental === alter ? null : alter });
            }}
          >
            <span className="glyph">{ACCIDENTAL_GLYPHS[alter]}</span>
          </button>
        ))}
        <button
          type="button"
          {...toggle(palette.courtesy)}
          data-testid="courtesy"
          aria-label={t('toolbar.courtesy')}
          title={t('toolbar.courtesy')}
          onClick={() => {
            setPalette({ courtesy: !palette.courtesy });
          }}
        >
          ( )
        </button>
      </div>
      <div className="tool-group" role="group" aria-label={t('toolbar.tuplet')}>
        <button
          type="button"
          {...toggle(palette.tuplet)}
          data-testid="tuplet"
          // The visible ratio is part of the name (WCAG 2.5.3).
          aria-label={`${t('toolbar.tuplet')} ${String(palette.ratio.actual)}:${String(palette.ratio.normal)}`}
          title={t('toolbar.tuplet')}
          onClick={() => {
            setPalette({ tuplet: !palette.tuplet });
          }}
        >
          {`${String(palette.ratio.actual)}:${String(palette.ratio.normal)}`}
        </button>
        <select
          aria-label={t('toolbar.tupletRatio')}
          data-testid="tuplet-ratio"
          value={`${String(palette.ratio.actual)}:${String(palette.ratio.normal)}`}
          onChange={(event) => {
            const [actual = 3, normal = 2] = event.target.value.split(':').map(Number);
            setPalette({ ratio: { actual, normal }, tuplet: true });
          }}
        >
          {RATIOS.map((value) => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </select>
      </div>
      <div className="tool-group" role="group" aria-label={t('toolbar.grace')}>
        {GRACE_KINDS.map((kind) => (
          <button
            key={kind}
            type="button"
            {...toggle(palette.grace === kind)}
            data-testid={`grace-${kind}`}
            aria-label={t(`toolbar.${kind}`)}
            title={t(`toolbar.${kind}`)}
            onClick={() => {
              setPalette({ grace: palette.grace === kind ? null : kind });
            }}
          >
            <span className="glyph">{GRACE_GLYPHS[kind]}</span>
          </button>
        ))}
      </div>
      <div className="tool-group" role="radiogroup" aria-label={t('toolbar.voice')}>
        {[0, 1, 2, 3].map((voice) => (
          <button
            key={voice}
            type="button"
            role="radio"
            aria-checked={palette.voice === voice}
            className={palette.voice === voice ? 'tool tool-on tool-text' : 'tool tool-text'}
            data-testid={`voice-${String(voice + 1)}`}
            aria-label={t('toolbar.voiceNumber', { number: voice + 1 })}
            title={t('toolbar.voiceNumber', { number: voice + 1 })}
            onClick={() => {
              setPalette({ voice });
            }}
          >
            {String(voice + 1)}
          </button>
        ))}
      </div>
      <div className="tool-group" role="group" aria-label={t('toolbar.marks')}>
        <button
          type="button"
          className="tool tool-text"
          data-testid="tie"
          aria-label={t('toolbar.tie')}
          title={t('toolbar.tie')}
          onClick={tie}
        >
          ‿
        </button>
        <button
          type="button"
          className="tool tool-text"
          data-testid="slur"
          aria-label={t('toolbar.slur')}
          title={t('toolbar.slur')}
          onClick={() => {
            spanOnSelection('slur');
          }}
        >
          ⌒
        </button>
        <button
          type="button"
          className="tool tool-text"
          data-testid="crescendo"
          aria-label={t('toolbar.crescendo')}
          title={t('toolbar.crescendo')}
          onClick={() => {
            spanOnSelection('crescendo');
          }}
        >
          {'<'}
        </button>
        <button
          type="button"
          className="tool tool-text"
          data-testid="diminuendo"
          aria-label={t('toolbar.diminuendo')}
          title={t('toolbar.diminuendo')}
          onClick={() => {
            spanOnSelection('diminuendo');
          }}
        >
          {'>'}
        </button>
        <button
          type="button"
          className="tool tool-text"
          data-testid="lyrics"
          aria-label={t('toolbar.lyrics')}
          title={t('toolbar.lyrics')}
          onClick={startLyrics}
        >
          {t('toolbar.lyricsShort')}
        </button>
      </div>
      <TechniqueTools />
    </div>
  );
}
