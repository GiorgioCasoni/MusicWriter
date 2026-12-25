import { useState } from 'react';
import { setBlockProperties } from '../../core/commands/blocks';
import {
  lyricsLines,
  mergeLyricsSection,
  moveLyricsSection,
  removeChordAnchor,
  setLyricsSectionLabel,
} from '../../core/commands/lyrics';
import type { LyricsBlock, MusicDocument } from '../../core/model/schema';
import { displayChordSymbol } from '../../core/theory/chord-symbols';
import { editorStore, useEditor } from '../editor/store';
import { useT } from '../i18n';
import { useNoteNames } from '../note-names';
import { CommitField, Toggle } from '../panels/fields';
import { caretSection, newSection, songOf } from './editing';
import { currentSongId, setSongColumns } from './song-actions';

export const SECTION_LABELS = ['verse', 'preChorus', 'chorus', 'bridge', 'intro', 'instrumental', 'outro'] as const;

/** The label of a section: one of the usual ones, none, or free text (LYR-7). */
function LabelChoice({ block, sectionId, label }: { block: LyricsBlock; sectionId: string; label: string }) {
  const t = useT();
  const known = SECTION_LABELS.map((key) => t(`lyrics.labels.${key}`));
  const [other, setOther] = useState(false);
  const free = other || (label !== '' && !known.includes(label));
  const set = (value: string): void => {
    editorStore.getState().dispatch(setLyricsSectionLabel, { blockId: block.id, sectionId, label: value });
  };
  return (
    <>
      <label className="field">
        <span>{t('lyrics.label')}</span>
        <select
          data-testid="section-label"
          value={free ? '*' : label}
          onChange={(event) => {
            const value = event.target.value;
            if (value === '*') setOther(true);
            else {
              setOther(false);
              set(value);
            }
          }}
        >
          <option value="">{t('lyrics.noLabel')}</option>
          {known.map((text) => (
            <option key={text} value={text}>
              {text}
            </option>
          ))}
          <option value="*">{t('lyrics.labelOther')}</option>
        </select>
      </label>
      {free && (
        <CommitField
          label={t('lyrics.labelOther')}
          value={label}
          testId="section-label-text"
          onCommit={(value) => {
            set(value);
          }}
        />
      )}
    </>
  );
}

/**
 * The top bar with a song (interface § 2.1): section and columns. It is there whenever the document has a
 * song, disabled outside one, so that the pages do not move when the caret enters a song.
 */
export function SongToolbar() {
  const t = useT();
  const doc = useEditor((s) => s.doc);
  const caret = useEditor((s) => s.lyricsCaret);
  useEditor((s) => s.lyricsChord);
  const blockId = currentSongId();
  const block = songOf(doc, blockId ?? '');
  if (!doc?.blocks.some((b) => b.type === 'lyrics')) return null;
  return (
    <div className="toolbar-group" role="group" aria-label={t('blocks.lyrics')} data-testid="song-toolbar">
      <button
        type="button"
        data-testid="song-new-section"
        title={t('lyrics.newSection')}
        disabled={!caret || !block}
        onPointerDown={(event) => {
          // The caret keeps the keyboard.
          event.preventDefault();
        }}
        onClick={() => {
          newSection(t('lyrics.labels.verse'));
        }}
      >
        {t('lyrics.section')}
      </button>
      {([1, 2] as const).map((columns) => (
        <button
          key={columns}
          type="button"
          data-testid={`song-columns-${String(columns)}`}
          aria-pressed={block?.columns === columns}
          disabled={!block}
          title={t(columns === 1 ? 'lyrics.oneColumn' : 'lyrics.twoColumns')}
          onPointerDown={(event) => {
            event.preventDefault();
          }}
          onClick={() => {
            if (block) setSongColumns(block.id, columns);
          }}
        >
          {columns === 1 ? '▯' : '▯▯'}
        </button>
      ))}
    </div>
  );
}

/** The properties of a song, of the section of the caret and of the chosen chord. */
export function SongProperties({ doc }: { doc: MusicDocument }) {
  const t = useT();
  const names = useNoteNames();
  const caret = useEditor((s) => s.lyricsCaret);
  const chosen = useEditor((s) => s.lyricsChord);
  const block = songOf(doc, caret?.blockId ?? chosen?.blockId ?? '');
  if (!block) return null;
  const editor = editorStore.getState();
  const section = caretSection(doc, caret);
  const sectionIndex = section ? block.sections.indexOf(section) : -1;
  const chords = lyricsLines(block).flatMap((l) => l.line.chords);
  const chord = chosen && chords.find((c) => c.id === chosen.chordId);
  // LYR-9: the symbols that have no diagram yet, each once, with the first chord that bears it.
  const missing = [...new Map(chords.filter((c) => !c.shapeId).map((c) => [c.symbol, c])).values()];
  return (
    <div className="properties" data-testid="song-properties">
      {chord && (
        <fieldset className="properties-section" data-testid="song-chord-properties">
          <legend>{t('lyrics.chord', { symbol: displayChordSymbol(chord.symbol, names) })}</legend>
          <div className="button-row">
            <button
              type="button"
              data-testid="song-chord-edit"
              onClick={() => {
                const line = lyricsLines(block).find((l) => l.line.chords.includes(chord))?.line;
                if (line)
                  editor.openLyricsChordField({ blockId: block.id, lineId: line.id, at: chord.at, chordId: chord.id });
              }}
            >
              {t('lyrics.chordEdit')}
            </button>
            <button
              type="button"
              data-testid="song-chord-diagram"
              onClick={() => {
                editor.openChordDialog({ kind: 'lyrics', blockId: block.id, chordId: chord.id });
              }}
            >
              {t('lyrics.chordDiagram')}
            </button>
            <button
              type="button"
              data-testid="song-chord-remove"
              onClick={() => editor.dispatch(removeChordAnchor, { blockId: block.id, chordId: chord.id })}
            >
              {t('lyrics.chordRemove')}
            </button>
          </div>
        </fieldset>
      )}
      {section && (
        <fieldset className="properties-section" data-testid="section-properties">
          <legend>{section.label || t('lyrics.section')}</legend>
          <LabelChoice block={block} sectionId={section.id} label={section.label} />
          <div className="button-row">
            <button
              type="button"
              className="icon"
              aria-label={t('lyrics.moveSectionUp')}
              title={t('lyrics.moveSectionUp')}
              disabled={sectionIndex === 0}
              onClick={() =>
                editor.dispatch(moveLyricsSection, {
                  blockId: block.id,
                  sectionId: section.id,
                  index: sectionIndex - 1,
                })
              }
            >
              ↑
            </button>
            <button
              type="button"
              className="icon"
              aria-label={t('lyrics.moveSectionDown')}
              title={t('lyrics.moveSectionDown')}
              disabled={sectionIndex === block.sections.length - 1}
              onClick={() =>
                editor.dispatch(moveLyricsSection, {
                  blockId: block.id,
                  sectionId: section.id,
                  index: sectionIndex + 1,
                })
              }
            >
              ↓
            </button>
            <button
              type="button"
              data-testid="section-join"
              disabled={sectionIndex === 0}
              onClick={() => editor.dispatch(mergeLyricsSection, { blockId: block.id, sectionId: section.id })}
            >
              {t('lyrics.joinSection')}
            </button>
          </div>
        </fieldset>
      )}
      <fieldset className="properties-section" data-testid="song-block-properties">
        <legend>{t('blocks.lyrics')}</legend>
        <label className="field">
          <span>{t('lyrics.columns')}</span>
          <select
            data-testid="song-columns"
            value={block.columns}
            onChange={(event) => {
              setSongColumns(block.id, event.target.value === '2' ? 2 : 1);
            }}
          >
            <option value={1}>{t('lyrics.oneColumn')}</option>
            <option value={2}>{t('lyrics.twoColumns')}</option>
          </select>
        </label>
        <Toggle
          label={t('lyrics.showDiagrams')}
          checked={block.showDiagrams}
          testId="song-show-diagrams"
          onChange={(showDiagrams) => {
            editor.dispatch(setBlockProperties, { blockId: block.id, properties: { showDiagrams } });
          }}
        />
        <div className="chord-list" data-testid="song-missing-diagrams">
          <span>{t('lyrics.withoutDiagram')}</span>
          {missing.length === 0 && <span className="muted">{t('lyrics.allWithDiagram')}</span>}
          {missing.map((c) => (
            <div className="chord-row" key={c.symbol}>
              <span className="chord-symbol">{displayChordSymbol(c.symbol, names)}</span>
              <button
                type="button"
                data-testid={`song-choose-${c.symbol}`}
                onClick={() => {
                  editor.openChordDialog({ kind: 'lyrics', blockId: block.id, chordId: c.id });
                }}
              >
                {t('lyrics.chooseDiagram')}
              </button>
            </div>
          ))}
        </div>
      </fieldset>
    </div>
  );
}
