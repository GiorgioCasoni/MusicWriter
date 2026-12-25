import { useEffect, useRef, useState } from 'react';
import { type Continues, setSyllable } from '../../core/input/edit';
import { nextNoteEvent } from '../../core/input/selection';
import { locateEvent } from '../../core/model/query';
import type { EngravedPage } from '../../engraving/types';
import { editorStore, useEditor } from '../editor/store';
import { useT } from '../i18n';

/** Where the syllable field goes on a page: under the head of the event, in page millimetres. */
function placeOf(page: EngravedPage, eventId: string, rowId: string, measureIndex: number, verse: number) {
  for (const { slice, x, y } of page.slices) {
    const head = slice.hits.find((h) => h.kind === 'head' && h.eventId === eventId && !h.onTab);
    const staff = slice.hits.find(
      (h) => h.kind === 'staff' && !h.tab && h.rowId === rowId && h.measureIndex === measureIndex,
    );
    if (head?.kind !== 'head' || staff?.kind !== 'staff') continue;
    const bottom = staff.topLineY + staff.lineSpacing * (staff.lines - 1);
    return {
      x: x + head.bounds.x + head.bounds.w / 2,
      y: y + bottom + staff.lineSpacing * (1.6 + 1.9 * (verse - 1)),
    };
  }
  return undefined;
}

/**
 * The syllable field (NOT-16): Space goes to the next note, «-» adds a hyphen and goes on,
 * «_» draws an extender and goes on, Enter writes and closes, Esc closes.
 */
export function LyricsEditor({ page }: { page: EngravedPage }) {
  const t = useT();
  const eventId = useEditor((s) => s.lyricsEventId);
  const doc = useEditor((s) => s.doc);
  const verse = useEditor((s) => s.palette.verse);
  const location = doc && eventId ? locateEvent(doc, eventId) : undefined;
  const existing = location?.event.lyrics?.find((l) => l.verse === verse);
  const [text, setText] = useState(existing?.text ?? '');
  const input = useRef<HTMLInputElement>(null);
  // Only a new event or verse resets the field.
  const target = `${eventId ?? ''}:${String(verse)}`;
  const [editing, setEditing] = useState(target);
  if (editing !== target) {
    setEditing(target);
    setText(existing?.text ?? '');
  }

  useEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, [target]);

  if (!doc || !eventId || !location) return null;
  const rowId = location.part.rows[location.rowIndex]?.id ?? '';
  const place = placeOf(page, eventId, rowId, location.measureIndex, verse);
  if (!place) return null;

  const commit = (continues: Continues): void => {
    const editor = editorStore.getState();
    const value = text.trim();
    const unchanged = value === (existing?.text ?? '') && (value === '' || existing?.continues === continues);
    if (!unchanged) editor.dispatch(setSyllable, { eventId, verse, text: value, continues });
  };
  const advance = (): void => {
    const editor = editorStore.getState();
    const current = editor.doc;
    const next = current ? nextNoteEvent(current, eventId) : undefined;
    editor.setLyricsEvent(next?.id ?? null);
    if (next) editor.select({ kind: 'events', blockId: location.block.id, anchor: next.id, focus: next.id });
  };

  return (
    <input
      ref={input}
      className="lyrics-editor"
      data-testid="lyrics-editor"
      aria-label={t('lyrics.field', { verse })}
      value={text}
      style={{ left: `${String((place.x / page.widthMm) * 100)}%`, top: `${String((place.y / page.heightMm) * 100)}%` }}
      onChange={(event) => {
        setText(event.target.value);
      }}
      onKeyDown={(event) => {
        const key = event.key;
        if (key === ' ' || key === '-' || key === '_') {
          event.preventDefault();
          commit(key === ' ' ? 'none' : key === '-' ? 'hyphen' : 'extender');
          advance();
        } else if (key === 'Enter') {
          event.preventDefault();
          commit(existing?.continues ?? 'none');
          editorStore.getState().setLyricsEvent(null);
        } else if (key === 'Escape') {
          event.preventDefault();
          editorStore.getState().setLyricsEvent(null);
        }
        event.stopPropagation();
      }}
    />
  );
}
