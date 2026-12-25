import { setBlockProperties } from '../../core/commands/blocks';
import {
  insertProgressionMeasures,
  moveDiagram,
  moveProgressionMeasure,
  type ProgressionChord,
  removeDiagram,
  removeProgressionMeasures,
  setDiagram,
  setProgressionChords,
  setProgressionMeasure,
  setProgressionTime,
} from '../../core/commands/chords';
import type { Command } from '../../core/commands/run';
import type { DiagramsBlock, MusicDocument, ProgressionBlock } from '../../core/model/schema';
import { displayChordSymbol } from '../../core/theory/chord-symbols';
import { editorStore } from '../editor/store';
import { useT } from '../i18n';
import { useNoteNames } from '../note-names';
import { Choice, CommitField, Toggle } from '../panels/fields';
import { ShapeView } from './ShapeView';

const dispatch = <A,>(command: Command<A>, args: A): boolean => editorStore.getState().dispatch(command, args);

/** CHD-8: the diagrams block, and the chosen diagram. */
export function DiagramsProperties({
  doc,
  block,
  itemId,
}: {
  doc: MusicDocument;
  block: DiagramsBlock;
  itemId?: string;
}) {
  const t = useT();
  const editor = editorStore.getState();
  const set = (properties: Record<string, unknown>): void => {
    dispatch(setBlockProperties, { blockId: block.id, properties });
  };
  const index = block.items.findIndex((i) => i.id === itemId);
  const item = block.items[index];
  const shape = item && doc.shapes.find((s) => s.id === item.shapeId);
  return (
    <>
      {item && shape && (
        <fieldset className="properties-section" data-testid="diagram-properties">
          <legend>{t('diagrams.item', { number: index + 1 })}</legend>
          <ShapeView shape={shape} showFingers={block.showFingers} />
          <CommitField
            label={t('diagrams.caption')}
            value={item.caption ?? ''}
            testId="diagram-caption"
            onCommit={(caption) => {
              dispatch(setDiagram, { blockId: block.id, itemId: item.id, caption });
            }}
          />
          <div className="button-row">
            <button
              type="button"
              data-testid="diagram-edit"
              onClick={() => {
                editor.openChordDialog({ kind: 'diagram', blockId: block.id, itemId: item.id });
              }}
            >
              {t('diagrams.edit')}
            </button>
            <button
              type="button"
              className="icon"
              aria-label={t('diagrams.moveLeft')}
              title={t('diagrams.moveLeft')}
              disabled={index === 0}
              onClick={() => dispatch(moveDiagram, { blockId: block.id, itemId: item.id, index: index - 1 })}
            >
              ←
            </button>
            <button
              type="button"
              className="icon"
              aria-label={t('diagrams.moveRight')}
              title={t('diagrams.moveRight')}
              disabled={index === block.items.length - 1}
              onClick={() => dispatch(moveDiagram, { blockId: block.id, itemId: item.id, index: index + 1 })}
            >
              →
            </button>
            <button
              type="button"
              data-testid="diagram-remove"
              onClick={() => dispatch(removeDiagram, { blockId: block.id, itemId: item.id })}
            >
              {t('diagrams.remove')}
            </button>
          </div>
        </fieldset>
      )}
      <fieldset className="properties-section" data-testid="diagrams-properties">
        <legend>{t('blocks.diagrams')}</legend>
        <button
          type="button"
          data-testid="diagram-add"
          onClick={() => {
            editor.openChordDialog({ kind: 'newDiagram', blockId: block.id });
          }}
        >
          {t('diagrams.add')}
        </button>
        <CommitField
          label={t('diagrams.perRow')}
          type="number"
          min={1}
          max={12}
          value={String(block.perRow)}
          testId="diagrams-per-row"
          onCommit={(v) => {
            set({ perRow: Math.min(12, Math.max(1, Math.round(Number(v)) || 1)) });
          }}
        />
        <Choice
          label={t('diagrams.size')}
          value={block.size}
          testId="diagrams-size"
          options={(['small', 'medium', 'large'] as const).map((value) => ({ value, label: t(`diagrams.${value}`) }))}
          onChange={(size) => {
            set({ size });
          }}
        />
        <Choice
          label={t('diagrams.orientation')}
          value={block.orientation}
          testId="diagrams-orientation"
          options={(['vertical', 'horizontal'] as const).map((value) => ({ value, label: t(`diagrams.${value}`) }))}
          onChange={(orientation) => {
            set({ orientation });
          }}
        />
        <Toggle
          label={t('diagrams.showFingers')}
          checked={block.showFingers}
          testId="diagrams-fingers"
          onChange={(showFingers) => {
            set({ showFingers });
          }}
        />
      </fieldset>
    </>
  );
}

/** CHD-9: the progression block, and the chosen measure with its chords. */
export function ProgressionProperties({ block, itemId }: { block: ProgressionBlock; itemId?: string }) {
  const t = useT();
  const names = useNoteNames();
  const editor = editorStore.getState();
  const index = block.measures.findIndex((m) => m.id === itemId);
  const measure = block.measures[index];
  const setChords = (chords: ProgressionChord[]): void => {
    if (measure) dispatch(setProgressionChords, { blockId: block.id, measureId: measure.id, chords });
  };
  return (
    <>
      {measure && (
        <fieldset className="properties-section" data-testid="progression-measure-properties">
          <legend>{t('progression.measure', { number: index + 1 })}</legend>
          <button
            type="button"
            data-testid="progression-type"
            onClick={() => {
              editor.editProgression({ blockId: block.id, measureId: measure.id });
            }}
          >
            {t('progression.type')}
          </button>
          {measure.chords.map((chord, i) => (
            <div className="chord-row" key={chord.id}>
              <span className="chord-symbol">{chord.symbol ? displayChordSymbol(chord.symbol, names) : 'N.C.'}</span>
              <label className="field">
                <span>{t('progression.beats')}</span>
                <input
                  type="number"
                  min={1}
                  max={block.time.beats}
                  data-testid={`progression-beats-${String(i)}`}
                  value={chord.beats}
                  onChange={(event) => {
                    // The next chord (or the previous, for the last one) gives or takes the difference.
                    const beats = Math.max(1, Math.round(Number(event.target.value)) || 1);
                    const other = i < measure.chords.length - 1 ? i + 1 : i - 1;
                    const rest = (measure.chords[other]?.beats ?? 0) - (beats - chord.beats);
                    if (other < 0 || rest < 1) return;
                    setChords(
                      measure.chords.map((c, k) => ({
                        symbol: c.symbol,
                        beats: k === i ? beats : k === other ? rest : c.beats,
                      })),
                    );
                  }}
                />
              </label>
              {chord.symbol && (
                <button
                  type="button"
                  data-testid={`progression-diagram-${String(i)}`}
                  onClick={() => {
                    editor.openChordDialog({
                      kind: 'progression',
                      blockId: block.id,
                      measureId: measure.id,
                      chordIndex: i,
                    });
                  }}
                >
                  {chord.shapeId ? t('progression.editDiagram') : t('progression.addDiagram')}
                </button>
              )}
            </div>
          ))}
          <CommitField
            label={t('progression.label')}
            value={measure.label ?? ''}
            testId="progression-label"
            onCommit={(label) => {
              dispatch(setProgressionMeasure, { blockId: block.id, measureId: measure.id, label });
            }}
          />
          <Toggle
            label={t('progression.repeatStart')}
            checked={measure.repeatStart === true}
            testId="progression-repeat-start"
            onChange={(repeatStart) => {
              dispatch(setProgressionMeasure, { blockId: block.id, measureId: measure.id, repeatStart });
            }}
          />
          <Toggle
            label={t('progression.repeatEnd')}
            checked={measure.repeatEnd !== undefined}
            testId="progression-repeat-end"
            onChange={(on) => {
              dispatch(setProgressionMeasure, {
                blockId: block.id,
                measureId: measure.id,
                repeatEnd: on ? { times: 2 } : null,
              });
            }}
          />
          {measure.repeatEnd && (
            <CommitField
              label={t('progression.times')}
              type="number"
              min={2}
              max={99}
              value={String(measure.repeatEnd.times)}
              testId="progression-times"
              onCommit={(v) => {
                dispatch(setProgressionMeasure, {
                  blockId: block.id,
                  measureId: measure.id,
                  repeatEnd: { times: Math.min(99, Math.max(2, Math.round(Number(v)) || 2)) },
                });
              }}
            />
          )}
          <div className="button-row">
            <button
              type="button"
              className="icon"
              aria-label={t('progression.moveLeft')}
              title={t('progression.moveLeft')}
              disabled={index === 0}
              onClick={() =>
                dispatch(moveProgressionMeasure, { blockId: block.id, measureId: measure.id, index: index - 1 })
              }
            >
              ←
            </button>
            <button
              type="button"
              className="icon"
              aria-label={t('progression.moveRight')}
              title={t('progression.moveRight')}
              disabled={index === block.measures.length - 1}
              onClick={() =>
                dispatch(moveProgressionMeasure, { blockId: block.id, measureId: measure.id, index: index + 1 })
              }
            >
              →
            </button>
            <button
              type="button"
              data-testid="progression-insert-before"
              onClick={() => dispatch(insertProgressionMeasures, { blockId: block.id, index, count: 1 })}
            >
              {t('progression.insertBefore')}
            </button>
            <button
              type="button"
              data-testid="progression-remove"
              disabled={block.measures.length === 1}
              onClick={() => dispatch(removeProgressionMeasures, { blockId: block.id, measureIds: [measure.id] })}
            >
              {t('progression.remove')}
            </button>
          </div>
        </fieldset>
      )}
      <fieldset className="properties-section" data-testid="progression-properties">
        <legend>{t('blocks.progression')}</legend>
        <button
          type="button"
          data-testid="progression-append"
          onClick={() =>
            dispatch(insertProgressionMeasures, { blockId: block.id, index: block.measures.length, count: 1 })
          }
        >
          {t('progression.append')}
        </button>
        <CommitField
          label={t('progression.perRow')}
          type="number"
          min={1}
          max={8}
          value={String(block.measuresPerRow)}
          testId="progression-per-row"
          onCommit={(v) => {
            dispatch(setBlockProperties, {
              blockId: block.id,
              properties: { measuresPerRow: Math.min(8, Math.max(1, Math.round(Number(v)) || 1)) },
            });
          }}
        />
        <CommitField
          label={t('progression.time')}
          value={`${String(block.time.beats)}/${String(block.time.beatType)}`}
          testId="progression-time"
          onCommit={(v) => {
            const match = /^\s*(\d+)\s*\/\s*(1|2|4|8|16)\s*$/.exec(v);
            if (!match) {
              editor.setNotice({ key: 'notice.badTime' });
              return;
            }
            dispatch(setProgressionTime, {
              blockId: block.id,
              beats: Number(match[1]),
              beatType: Number(match[2]) as ProgressionBlock['time']['beatType'],
            });
          }}
        />
        <Toggle
          label={t('progression.showDiagrams')}
          checked={block.showDiagrams}
          testId="progression-show-diagrams"
          onChange={(showDiagrams) => {
            dispatch(setBlockProperties, { blockId: block.id, properties: { showDiagrams } });
          }}
        />
      </fieldset>
    </>
  );
}
