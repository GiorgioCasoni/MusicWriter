import { describe, expect, it } from 'vitest';
import { insertEvent } from '../commands/events';
import { run } from '../commands/run';
import { createIdGenerator } from '../ids';
import { emptyDocument } from '../testing';
import { canRedo, canUndo, emptyHistory, record, redo, undo } from './history';

const C4 = { step: 'C', alter: 0, octave: 4 } as const;
const args = (n: number) => ({
  blockId: 'S',
  partId: 'P',
  measureId: 'm1',
  rowId: 'rt',
  voiceIndex: 0,
  onset: [n, 4] as [number, number],
  duration: { base: 4, dots: 0 } as const,
  content: { type: 'notes' as const, notes: [{ pitch: C4 }] },
});

function steps(count: number, gesture?: (i: number) => string | undefined) {
  const start = emptyDocument();
  const ctx = { ids: createIdGenerator(start) };
  let doc = start;
  let history = emptyHistory(3);
  for (let i = 0; i < count; i++) {
    const result = run(doc, insertEvent, args(i % 4), ctx);
    if (!result.ok) throw new Error('refused');
    doc = result.value.doc;
    history = record(history, result.value, gesture?.(i));
  }
  return { start, doc, history };
}

describe('history', () => {
  it('undoes and redoes step by step', () => {
    const { start, doc, history } = steps(2);
    const once = undo(history, doc);
    const twice = once && undo(once.history, once.doc);
    expect(twice?.doc).toEqual(start);
    expect(twice && canUndo(twice.history)).toBe(false);
    const again = twice && redo(twice.history, twice.doc);
    expect(again && canRedo(again.history)).toBe(true);
    const all = again && redo(again.history, again.doc);
    expect(all?.doc).toEqual(doc);
    expect(all && redo(all.history, all.doc)).toBeUndefined();
    expect(undo(emptyHistory(), start)).toBeUndefined();
  });

  it('commands of one gesture are undone together', () => {
    const { start, doc, history } = steps(3, () => 'drag-1');
    expect(history.done).toHaveLength(1);
    expect(undo(history, doc)?.doc).toEqual(start);
  });

  it('keeps at most the limit, and a new command clears redo', () => {
    const { doc, history } = steps(5);
    expect(history.done).toHaveLength(3);
    const back = undo(history, doc);
    if (!back) throw new Error('no undo');
    const ctx = { ids: createIdGenerator(back.doc) };
    const result = run(back.doc, insertEvent, args(1), ctx);
    if (!result.ok) throw new Error('refused');
    expect(record(back.history, result.value).undone).toHaveLength(0);
    expect(record(back.history, { ...result.value, patches: [] })).toBe(back.history);
  });
});
