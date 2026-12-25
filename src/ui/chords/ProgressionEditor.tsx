import { useEffect, useRef, useState } from 'react';
import { readMeasureText, setProgressionChords, splitBeats } from '../../core/commands/chords';
import type { EngravedPage } from '../../engraving/types';
import { editorStore, useEditor } from '../editor/store';
import { useT } from '../i18n';

/** Where the field of a progression measure goes: over the measure, in page millimetres. */
function boxOf(page: EngravedPage, blockId: string, measureId: string) {
  for (const { slice, x, y } of page.slices) {
    const hit = slice.hits.find((h) => h.kind === 'item' && h.blockId === blockId && h.itemId === measureId);
    if (hit) return { x: x + hit.bounds.x, y: y + hit.bounds.y + hit.bounds.h / 2, w: hit.bounds.w };
  }
  return undefined;
}

/** CHD-9: the chords of a measure, typed as text: «D7 G7» shares the beats, «N.C.» for no chord. */
export function measureText(chords: readonly { symbol: string | null }[]): string {
  return chords.map((c) => c.symbol ?? 'N.C.').join(' ');
}

/**
 * The text field over a progression measure (interface § 2.2: in the other blocks you click and type).
 * Enter writes, Tab and Shift+Tab write and go to the next or previous measure, Esc closes.
 */
export function ProgressionEditor({ page }: { page: EngravedPage }) {
  const t = useT();
  const editing = useEditor((s) => s.progressionEditing);
  const doc = useEditor((s) => s.doc);
  const block = doc?.blocks.find((b) => b.id === editing?.blockId);
  const progression = block?.type === 'progression' ? block : undefined;
  const index = progression?.measures.findIndex((m) => m.id === editing?.measureId) ?? -1;
  const measure = progression?.measures[index];
  const current = measure ? measureText(measure.chords) : '';
  const [text, setText] = useState(current);
  const [target, setTarget] = useState(editing?.measureId);
  if (target !== editing?.measureId) {
    setTarget(editing?.measureId);
    setText(current);
  }
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, [target]);

  if (!editing || !progression || !measure) return null;
  const box = boxOf(page, progression.id, measure.id);
  if (!box) return null;

  /** Writes the measure; false when the text has more chords than beats. */
  const commit = (): boolean => {
    if (text.trim() === current) return true;
    const symbols = readMeasureText(text);
    const beats = splitBeats(symbols.length, progression.time.beats);
    const editor = editorStore.getState();
    if (!beats) {
      editor.setNotice({ key: 'notice.tooManyChords', values: { beats: progression.time.beats } });
      return false;
    }
    return editor.dispatch(setProgressionChords, {
      blockId: progression.id,
      measureId: measure.id,
      chords: symbols.map((symbol, i) => ({ symbol, beats: beats[i] ?? 1 })),
    });
  };
  const go = (step: number): void => {
    const next = progression.measures[index + step];
    const editor = editorStore.getState();
    if (next) {
      editor.focusBlock({ blockId: progression.id, itemId: next.id });
      editor.editProgression({ blockId: progression.id, measureId: next.id });
    } else editor.editProgression(null);
  };

  return (
    <input
      ref={input}
      className="progression-editor"
      data-testid="progression-editor"
      aria-label={t('progression.field', { measure: index + 1 })}
      value={text}
      style={{
        left: `${String((box.x / page.widthMm) * 100)}%`,
        top: `${String((box.y / page.heightMm) * 100)}%`,
        width: `${String((box.w / page.widthMm) * 100)}%`,
      }}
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
          if (commit()) editorStore.getState().editProgression(null);
        } else if (event.key === 'Tab') {
          event.preventDefault();
          if (commit()) go(event.shiftKey ? -1 : 1);
        } else if (event.key === 'Escape') {
          event.preventDefault();
          editorStore.getState().editProgression(null);
        }
      }}
    />
  );
}
