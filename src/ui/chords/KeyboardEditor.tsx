import type { KeyboardShape } from '../../core/chords/library';
import { pitchToMidi } from '../../core/model/pitch';
import { spellMidi } from '../../core/theory/spelling';
import { useT } from '../i18n';

type Draft = Omit<KeyboardShape, 'id'>;

const WHITE = [0, 2, 4, 5, 7, 9, 11];
const BLACK_AFTER: Record<number, number> = { 1: 0, 3: 1, 6: 3, 8: 4, 10: 5 };
const KEY_PX = 26;
const HEIGHT_PX = 110;

/** A click on a key: pressed or not (CHD-5). A new note is named with sharps, or flats if the chord has them. */
export function toggleKey(draft: Draft, midi: number): Draft {
  const pressed = draft.notes.some((n) => pitchToMidi(n) === midi);
  if (pressed) return { ...draft, notes: draft.notes.filter((n) => pitchToMidi(n) !== midi) };
  const flats = draft.notes.some((n) => n.alter < 0) || /^[A-G]b|^(Do|Re|Mi|Fa|Sol|La|Si)b/i.test(draft.symbol);
  const notes = [...draft.notes, spellMidi(midi, flats ? -1 : 0)].sort((a, b) => pitchToMidi(a) - pitchToMidi(b));
  return { ...draft, notes };
}

/** The keys of the drawn octaves, clickable. */
export function KeyboardEditor({ draft, onChange }: { draft: Draft; onChange: (draft: Draft) => void }) {
  const t = useT();
  const first = (draft.firstOctave + 1) * 12;
  const whites = draft.octaves * 7 + 1;
  const pressed = new Set(draft.notes.map(pitchToMidi));
  const key = (midi: number, x: number, w: number, h: number, black: boolean) => (
    <rect
      key={midi}
      x={x}
      y={0}
      width={w}
      height={h}
      className={['key', black ? 'key-black' : 'key-white', pressed.has(midi) ? 'key-pressed' : ''].join(' ')}
      data-testid={`chord-key-${String(midi)}`}
      aria-label={t('chord.key', { midi })}
      aria-pressed={pressed.has(midi)}
      onClick={() => {
        onChange(toggleKey(draft, midi));
      }}
    />
  );
  return (
    <svg className="keyboard-editor" width={whites * KEY_PX + 2} height={HEIGHT_PX + 2} data-testid="chord-keyboard">
      <g transform="translate(1 1)">
        {Array.from({ length: whites }, (_, i) =>
          key(first + Math.floor(i / 7) * 12 + (WHITE[i % 7] ?? 0), i * KEY_PX, KEY_PX, HEIGHT_PX, false),
        )}
        {Array.from({ length: draft.octaves }, (_, octave) =>
          Object.entries(BLACK_AFTER).map(([semitone, after]) =>
            key(
              first + octave * 12 + Number(semitone),
              (octave * 7 + after + 1) * KEY_PX - KEY_PX * 0.3,
              KEY_PX * 0.6,
              HEIGHT_PX * 0.62,
              true,
            ),
          ),
        )}
      </g>
    </svg>
  );
}
