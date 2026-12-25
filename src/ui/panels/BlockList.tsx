import { useState } from 'react';
import { addPart, movePart, removePart, setPartProperties } from '../../core/commands/structure';
import { instrumentDefinition } from '../../core/instruments/catalog';
import type { NewPart } from '../../core/model/new-document';
import type { Block, ScoreBlock } from '../../core/model/schema';
import {
  addNewBlock,
  addNewScoreBlock,
  currentBlockId,
  duplicateCurrentBlock,
  moveBlockBy,
  moveBlockTo,
  NEW_BLOCK_TYPES,
  removeBlockById,
} from '../blocks/block-actions';
import { editorStore, useEditor } from '../editor/store';
import { useT } from '../i18n';
import { InstrumentDialog } from './InstrumentDialog';

/** Adds the chosen instruments at the end of a score, as one undo step. */
function addParts(blockId: string, parts: NewPart[]): void {
  editorStore.getState().dispatch(
    (draft, args: { parts: NewPart[] }, ctx) => {
      for (const part of args.parts) {
        const reason = addPart(
          draft,
          {
            blockId,
            instrument: { definition: instrumentDefinition(part.entry, part) },
            name: part.name,
            shortName: part.shortName,
            view: part.entry.view,
            clefs: part.entry.clefs,
          },
          ctx,
        );
        if (reason) return reason;
      }
      return undefined;
    },
    { parts },
  );
}

/** The first words of a text, for its entry in the list. */
const firstWords = (text: string): string => {
  const line = text.trim().split('\n')[0] ?? '';
  return line.length > 28 ? `${line.slice(0, 27).trimEnd()}…` : line;
};

/** Chooses a block from the list: a song gets the caret at its start, a text at its end, the others are chosen. */
function chooseBlock(block: Block, chosen: boolean): void {
  const editor = editorStore.getState();
  if (chosen) {
    editor.focusBlock(null);
    editor.setLyricsCaret(null);
    editor.setTextCaret(null);
    return;
  }
  if (block.type === 'lyrics') {
    const first = block.sections[0]?.lines[0];
    if (first) {
      editor.setLyricsCaret({
        blockId: block.id,
        anchor: { lineId: first.id, at: 0 },
        focus: { lineId: first.id, at: 0 },
      });
      return;
    }
  }
  // A text gets the caret at its end: from the keyboard, typing goes on there.
  if (block.type === 'text') {
    editor.setTextCaret({ blockId: block.id, anchor: block.text.length, focus: block.text.length });
    return;
  }
  editor.focusBlock({ blockId: block.id });
}

function PartList({
  block,
  focusedPart,
  onFocusPart,
  onAdd,
}: {
  block: ScoreBlock;
  focusedPart: string | null;
  onFocusPart: (id: string | null) => void;
  onAdd: () => void;
}) {
  const t = useT();
  const [dragged, setDragged] = useState<string | null>(null);
  const { dispatch } = editorStore.getState();
  return (
    <>
      <ul className="part-list" data-testid="part-list">
        {block.parts.map((part, index) => (
          <li
            key={part.id}
            draggable
            className={[
              focusedPart === part.id ? 'part part-focused' : 'part',
              dragged === part.id ? 'part-dragged' : '',
            ]
              .join(' ')
              .trim()}
            data-testid="part"
            onDragStart={(event) => {
              event.stopPropagation();
              setDragged(part.id);
            }}
            onDragEnd={() => {
              setDragged(null);
            }}
            onDragOver={(event) => {
              if (dragged) event.preventDefault();
            }}
            onDrop={(event) => {
              if (!dragged) return;
              event.preventDefault();
              event.stopPropagation();
              if (dragged !== part.id) dispatch(movePart, { blockId: block.id, partId: dragged, index });
              setDragged(null);
            }}
          >
            <button
              type="button"
              className="part-name"
              aria-pressed={focusedPart === part.id}
              onClick={() => {
                onFocusPart(focusedPart === part.id ? null : part.id);
              }}
            >
              {part.name || t('blocks.unnamed')}
            </button>
            {/* NOT-25: a hidden instrument is not drawn, printed or exported; one at least stays shown. */}
            <input
              type="checkbox"
              className="part-shown"
              data-testid="part-shown"
              aria-label={t('blocks.show', { name: part.name })}
              title={t('blocks.show', { name: part.name })}
              checked={part.visible}
              disabled={part.visible && block.parts.filter((p) => p.visible).length === 1}
              onChange={(event) =>
                dispatch(setPartProperties, {
                  blockId: block.id,
                  partId: part.id,
                  properties: { visible: event.target.checked },
                })
              }
            />
            <button
              type="button"
              className="icon"
              aria-label={t('blocks.moveUp', { name: part.name })}
              title={t('blocks.moveUp', { name: part.name })}
              disabled={index === 0}
              onClick={() => dispatch(movePart, { blockId: block.id, partId: part.id, index: index - 1 })}
            >
              ↑
            </button>
            <button
              type="button"
              className="icon"
              aria-label={t('blocks.moveDown', { name: part.name })}
              title={t('blocks.moveDown', { name: part.name })}
              disabled={index === block.parts.length - 1}
              onClick={() => dispatch(movePart, { blockId: block.id, partId: part.id, index: index + 1 })}
            >
              ↓
            </button>
            <button
              type="button"
              className="icon"
              aria-label={t('blocks.remove', { name: part.name })}
              title={t('blocks.remove', { name: part.name })}
              disabled={block.parts.length === 1}
              onClick={() => {
                if (dispatch(removePart, { blockId: block.id, partId: part.id }) && focusedPart === part.id)
                  onFocusPart(null);
              }}
            >
              ✕
            </button>
          </li>
        ))}
      </ul>
      <button type="button" className="add-instrument" data-testid="add-instrument" onClick={onAdd}>
        {t('blocks.addInstrument')}
      </button>
    </>
  );
}

/**
 * The left panel (interface § 2.1, DOC-2): every block of the document in order and, inside a score, its
 * instruments (NOT-1). A block is chosen with a click; it moves by dragging, with its arrows or with Alt+↑/↓
 * on its name; it is duplicated (Ctrl+D) and removed from its buttons. «+ Blocco» adds after the current one.
 */
export function BlockList({
  focusedPart,
  onFocusPart,
}: {
  focusedPart: string | null;
  onFocusPart: (id: string | null) => void;
}) {
  const t = useT();
  const doc = useEditor((s) => s.doc);
  const current = useEditor(currentBlockId);
  const documentChosen = useEditor((s) => s.documentChosen);
  const [adding, setAdding] = useState<string | null>(null);
  const [newScore, setNewScore] = useState(false);
  const [dragged, setDragged] = useState<string | null>(null);
  const [blockMenu, setBlockMenu] = useState(false);
  if (!doc) return <p className="muted">{t('panel.noBlocks')}</p>;
  const verse = t('lyrics.labels.verse');

  const label = (block: Block): string => {
    if (block.type === 'text') return firstWords(block.text) || t('blocks.emptyText');
    return t(`blocks.${block.type}`);
  };
  const focusName = (blockId: string): void => {
    // After a move React keeps the element: the focus stays on the moved block's name.
    requestAnimationFrame(() => {
      document.querySelector<HTMLElement>(`[data-block-id="${blockId}"] .block-name`)?.focus();
    });
  };

  return (
    <>
      <div className={documentChosen ? 'part part-focused document-entry' : 'part document-entry'}>
        <button
          type="button"
          className="part-name block-name"
          data-testid="block-document"
          aria-pressed={documentChosen}
          onClick={() => {
            editorStore.getState().chooseDocument(!documentChosen);
          }}
        >
          {t('blocks.document')}
        </button>
      </div>
      <ol className="block-list" data-testid="block-list" aria-label={t('blocks.list')}>
        {doc.blocks.map((block, index) => {
          const name = label(block);
          const chosen = current === block.id;
          return (
            <li
              key={block.id}
              className={['block-entry', chosen ? 'block-chosen' : '', dragged === block.id ? 'part-dragged' : '']
                .join(' ')
                .trim()}
              data-testid="block"
              data-block-id={block.id}
              data-block-type={block.type}
              draggable
              onDragStart={() => {
                setDragged(block.id);
              }}
              onDragEnd={() => {
                setDragged(null);
              }}
              onDragOver={(event) => {
                if (dragged) event.preventDefault();
              }}
              onDrop={(event) => {
                if (!dragged) return;
                event.preventDefault();
                if (dragged !== block.id) moveBlockTo(dragged, index);
                setDragged(null);
              }}
            >
              <div className={chosen ? 'part part-focused' : 'part'}>
                <button
                  type="button"
                  className="part-name block-name"
                  data-testid={`block-${block.type}`}
                  aria-pressed={chosen}
                  onClick={() => {
                    chooseBlock(block, chosen);
                  }}
                  onKeyDown={(event) => {
                    if (!event.altKey || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return;
                    event.preventDefault();
                    if (moveBlockBy(block.id, event.key === 'ArrowUp' ? -1 : 1)) focusName(block.id);
                  }}
                >
                  {name}
                </button>
                <button
                  type="button"
                  className="icon"
                  aria-label={t('blocks.moveBlockUp', { name })}
                  title={t('blocks.moveBlockUp', { name })}
                  disabled={index === 0}
                  onClick={() => moveBlockBy(block.id, -1)}
                >
                  ↑
                </button>
                <button
                  type="button"
                  className="icon"
                  aria-label={t('blocks.moveBlockDown', { name })}
                  title={t('blocks.moveBlockDown', { name })}
                  disabled={index === doc.blocks.length - 1}
                  onClick={() => moveBlockBy(block.id, 1)}
                >
                  ↓
                </button>
                <button
                  type="button"
                  className="icon"
                  data-testid="block-duplicate"
                  aria-label={t('blocks.duplicateBlock', { name })}
                  title={t('blocks.duplicateBlock', { name })}
                  onClick={() => {
                    editorStore.getState().focusBlock({ blockId: block.id });
                    duplicateCurrentBlock();
                  }}
                >
                  ⧉
                </button>
                <button
                  type="button"
                  className="icon"
                  data-testid="block-remove"
                  aria-label={t('blocks.removeBlock', { name })}
                  title={t('blocks.removeBlock', { name })}
                  onClick={() => removeBlockById(block.id)}
                >
                  ✕
                </button>
              </div>
              {block.type === 'score' && (
                <PartList
                  block={block}
                  focusedPart={focusedPart}
                  onFocusPart={onFocusPart}
                  onAdd={() => {
                    setAdding(block.id);
                  }}
                />
              )}
            </li>
          );
        })}
      </ol>
      <div className="add-block">
        <button
          type="button"
          data-testid="add-block"
          aria-expanded={blockMenu}
          onClick={() => {
            setBlockMenu(!blockMenu);
          }}
        >
          {t('blocks.addBlock')}
        </button>
        {blockMenu && (
          <div className="add-block-menu" role="menu">
            {NEW_BLOCK_TYPES.map((type) => (
              <button
                key={type}
                type="button"
                role="menuitem"
                data-testid={`add-block-${type}`}
                onClick={() => {
                  setBlockMenu(false);
                  if (type === 'score') setNewScore(true);
                  else addNewBlock(type, verse);
                }}
              >
                {t(ADD_LABELS[type])}
              </button>
            ))}
          </div>
        )}
      </div>
      {adding && (
        <InstrumentDialog
          purpose="add"
          onDone={(parts) => {
            if (parts) addParts(adding, parts);
            setAdding(null);
          }}
        />
      )}
      {newScore && (
        <InstrumentDialog
          purpose="new"
          onDone={(parts) => {
            if (parts) addNewScoreBlock(parts);
            setNewScore(false);
          }}
        />
      )}
    </>
  );
}

const ADD_LABELS = {
  score: 'blocks.addScore',
  lyrics: 'blocks.addLyrics',
  diagrams: 'blocks.addDiagrams',
  progression: 'blocks.addProgression',
  text: 'blocks.addText',
  pageBreak: 'blocks.addPageBreak',
} as const;
