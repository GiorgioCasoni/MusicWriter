import { useEffect, useRef, useState } from 'react';
import { lyricsLines } from '../../core/commands/lyrics';
import { displayChordSymbol } from '../../core/theory/chord-symbols';
import type { EngravedPage } from '../../engraving/types';
import { editorStore, useEditor } from '../editor/store';
import { useT } from '../i18n';
import { useNoteNames } from '../note-names';
import { closeChordField, commitChordField, fieldAtNextWord } from './chord-field';
import { isCollapsed, ordered, songOf } from './editing';
import { caretBox, chordX, rowsOf, rowsOnPage } from './geometry';
import { useLyricsPointer } from './lyrics-input';

const ACCENT = '#1f5fbf';
const pct = (value: number, of: number): string => `${String((value / of) * 100)}%`;

/** The selection of a song on one page: a rectangle per row it covers. */
function selectionBoxes(page: EngravedPage) {
  const editor = editorStore.getState();
  const caret = editor.lyricsCaret;
  const block = songOf(editor.doc, caret?.blockId ?? '');
  if (!caret || !block || isCollapsed(caret)) return [];
  const { from, to } = ordered(block, caret);
  const order = lyricsLines(block).map((l) => l.line.id);
  const first = order.indexOf(from.lineId);
  const last = order.indexOf(to.lineId);
  return rowsOnPage(page, block.id).flatMap((row) => {
    const index = order.indexOf(row.region.lineId);
    if (index < first || index > last) return [];
    const carets = row.region.carets;
    const start = index === first ? from.at : -1;
    const end = index === last ? to.at : Infinity;
    const inside = carets.filter((c) => c.at >= start && c.at <= end);
    const a = inside[0];
    const b = inside[inside.length - 1];
    if (!a || !b) return [];
    // A whole line chosen past its end shows a little more, so that an empty line shows too.
    const extra = index < last && b.at === row.region.lineLength ? row.region.spaceMm : 0;
    return [
      {
        key: `${row.region.lineId}-${String(row.oy)}`,
        x: row.ox + a.x,
        y: row.oy + row.region.textTop,
        w: b.x - a.x + extra,
        h: row.region.textHeight,
      },
    ];
  });
}

/** Caret, selection, chosen chord, `+` and dragged chord of a song on this page (no export sees them). */
function SongMarks({ page }: { page: EngravedPage }) {
  const caret = useEditor((s) => s.lyricsCaret);
  const chosen = useEditor((s) => s.lyricsChord);
  useEditor((s) => s.doc);
  const plus = useLyricsPointer((s) => (s.plus?.page === page.number ? s.plus : null));
  const drag = useLyricsPointer((s) => (s.drag?.page === page.number ? s.drag : null));
  const box = caret ? caretBox({ pages: [page] }, caret.blockId, caret.focus) : undefined;
  const selected = selectionBoxes(page);
  const chordBox = (() => {
    if (!chosen) return undefined;
    for (const row of rowsOnPage(page, chosen.blockId)) {
      const chord = row.region.chords.find((c) => c.chordId === chosen.chordId);
      if (chord) return { x: row.ox + chord.x, y: row.oy, w: chord.w, h: row.region.chordBand };
    }
    return undefined;
  })();
  if (!box && selected.length === 0 && !chordBox && !plus && !drag) return null;
  return (
    <svg
      className="page-overlay"
      viewBox={`0 0 ${String(page.widthMm)} ${String(page.heightMm)}`}
      aria-hidden="true"
      data-testid="song-marks"
    >
      {selected.map((r) => (
        <rect key={r.key} x={r.x} y={r.y} width={r.w} height={r.h} fill={ACCENT} fillOpacity={0.2} />
      ))}
      {box && (
        <line
          className="song-caret"
          data-testid="song-caret"
          x1={box.x}
          x2={box.x}
          y1={box.y + box.h * 0.08}
          y2={box.y + box.h * 0.92}
          stroke={ACCENT}
          strokeWidth={0.3}
        />
      )}
      {chordBox && (
        <rect
          data-testid="song-chord-chosen"
          x={chordBox.x - 0.5}
          y={chordBox.y}
          width={chordBox.w + 1}
          height={chordBox.h}
          rx={0.4}
          fill={ACCENT}
          fillOpacity={0.18}
          stroke={ACCENT}
          strokeWidth={0.2}
        />
      )}
      {plus && (
        <text x={plus.x} y={plus.y + 3.2} fill={ACCENT} fontSize={4} fontWeight="bold" data-testid="song-plus">
          +
        </text>
      )}
      {drag && (
        <text x={drag.x} y={drag.y + 3.4} fill={ACCENT} fontSize={3.6} fontWeight="bold" opacity={0.7}>
          {drag.symbol}
        </text>
      )}
    </svg>
  );
}

/** The chord field over a line (LYR-2): Enter writes, Tab goes to the next word, Esc closes. */
function ChordField({ page }: { page: EngravedPage }) {
  const t = useT();
  const names = useNoteNames();
  const field = useEditor((s) => s.lyricsChordField);
  const doc = useEditor((s) => s.doc);
  const block = songOf(doc, field?.blockId ?? '');
  const chord =
    field?.chordId && block
      ? lyricsLines(block)
          .flatMap((l) => l.line.chords)
          .find((c) => c.id === field.chordId)
      : undefined;
  const initial = chord ? displayChordSymbol(chord.symbol, names) : '';
  const key = field ? `${field.lineId}:${String(field.at)}:${field.chordId ?? ''}` : '';
  const [text, setText] = useState(initial);
  const [shown, setShown] = useState(key);
  if (shown !== key) {
    setShown(key);
    setText(initial);
  }
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, [key]);
  if (!field) return null;
  const row = rowsOf({ pages: [page] }, field.blockId).find(
    (r) =>
      r.region.lineId === field.lineId &&
      (r.region.carets.some((c) => c.at === field.at) || (r.region.lastRow && field.at >= r.region.lineLength)),
  );
  if (!row) return null;
  const editor = editorStore.getState();
  const commit = (): boolean => (text.trim() === initial.trim() && chord ? true : commitChordField(field, text));
  return (
    <input
      ref={ref}
      className="song-chord-field"
      data-testid="song-chord-field"
      aria-label={t('lyrics.chordField')}
      value={text}
      style={{ left: pct(chordX(row, field.at), page.widthMm), top: pct(row.oy, page.heightMm) }}
      onChange={(event) => {
        setText(event.target.value);
      }}
      onPointerDown={(event) => {
        event.stopPropagation();
      }}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === 'Enter') {
          event.preventDefault();
          if (commit()) closeChordField(field);
        } else if (event.key === 'Tab') {
          event.preventDefault();
          if (commit()) editor.openLyricsChordField(fieldAtNextWord(field, event.shiftKey ? -1 : 1));
        } else if (event.key === 'Escape') {
          event.preventDefault();
          closeChordField(field);
        }
      }}
    />
  );
}

export function SongEditor({ page }: { page: EngravedPage }) {
  return (
    <>
      <SongMarks page={page} />
      <ChordField page={page} />
    </>
  );
}
