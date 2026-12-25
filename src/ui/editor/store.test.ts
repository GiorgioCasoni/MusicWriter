import { describe, expect, it, vi } from 'vitest';
import { writeAt, type WriteArgs } from '../../core/input/write';
import { InvariantError } from '../../core/commands/run';
import { emptyDocument } from '../../core/testing';
import { createEditorStore, isDirty } from './store';

const note = (octave: number, over: Partial<WriteArgs> = {}): WriteArgs => ({
  blockId: 'S',
  partId: 'P',
  measureId: 'm1',
  rowId: 'rt',
  voiceIndex: 0,
  onset: [0, 1],
  duration: { base: 4, dots: 0 },
  rest: false,
  pitch: { step: 'G', alter: 0, octave },
  ...over,
});

const loaded = () => {
  const store = createEditorStore();
  store.getState().load(emptyDocument(), 'test', true);
  return store;
};

describe('editor state', () => {
  it('DOC-7: each command is one undo step; a gesture key groups a drag into one', () => {
    const store = loaded();
    const { dispatch } = store.getState();
    expect(dispatch(writeAt, note(4))).toBe(true);
    expect(dispatch(writeAt, note(5, { onset: [1, 4] }))).toBe(true);
    expect(dispatch(writeAt, note(3, { onset: [1, 2] }), 'drag-1')).toBe(true);
    expect(dispatch(writeAt, note(2, { onset: [3, 4] }), 'drag-1')).toBe(true);
    const steps = (): number => {
      let n = 0;
      while (store.getState().undo()) n += 1;
      return n;
    };
    expect(steps()).toBe(3);
    expect(store.getState().undo()).toBe(false);
    expect(store.getState().redo()).toBe(true);
  });

  it('DOC-9: changes count as unsaved until saved; undoing back to the saved state does not', () => {
    const store = loaded();
    expect(isDirty(store.getState())).toBe(false);
    store.getState().dispatch(writeAt, note(4));
    expect(isDirty(store.getState())).toBe(true);
    expect(isDirty(store.getState())).toBe(true);
    store.getState().undo();
    expect(isDirty(store.getState())).toBe(false);
    store.getState().redo();
    store.getState().markSaved('saved');
    expect(isDirty(store.getState())).toBe(false);
    expect(store.getState()).toMatchObject({ name: 'saved', hasFile: true });
    expect(isDirty(createEditorStore().getState())).toBe(false);
  });

  it('a refused command leaves the document and shows the reason', () => {
    const store = loaded();
    const before = store.getState().doc;
    expect(
      store
        .getState()
        .dispatch(
          writeAt,
          note(4, { onset: [3, 4], duration: { base: 2, dots: 0 }, tuplet: { actual: 3, normal: 2 } }),
        ),
    ).toBe(false);
    expect(store.getState().doc).toBe(before);
    expect(store.getState().notice).toEqual({ reason: { code: 'tupletAcrossBarline' } });
  });

  it('a command that breaks the model rules is a bug: the document stays, a message says so', () => {
    const store = loaded();
    const before = store.getState().doc;
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const broken = (draft: { blocks: unknown[] }): undefined => {
      // The lyrics block a second time: two blocks with one id.
      draft.blocks.push(JSON.parse(JSON.stringify(draft.blocks[1])) as unknown);
      return undefined;
    };
    expect(store.getState().dispatch(broken as never, {})).toBe(false);
    expect(store.getState().doc).toBe(before);
    expect(store.getState().notice).toEqual({ key: 'notice.internal' });
    expect(error).toHaveBeenCalledWith(expect.any(InvariantError));
    error.mockRestore();
  });

  it('after undo a selection of notes that no longer exist is dropped, a stale note is forgotten', () => {
    const store = loaded();
    const { dispatch, select } = store.getState();
    dispatch(writeAt, note(4));
    dispatch(writeAt, note(5));
    const event = store.getState().doc?.blocks[0];
    if (event?.type !== 'score') throw new Error('no score');
    const written = event.parts[0]?.measures[0]?.rows[0]?.voices[0]?.events[0];
    const [low, high] = written?.notes ?? [];
    select({
      kind: 'events',
      blockId: 'S',
      anchor: written?.id ?? '',
      focus: written?.id ?? '',
      noteId: high?.id ?? '',
    });
    store.getState().undo();
    expect(store.getState().selection).toEqual({
      kind: 'events',
      blockId: 'S',
      anchor: written?.id,
      focus: written?.id,
    });
    expect(low).toBeDefined();
    store.getState().undo();
    expect(store.getState().selection).toBeNull();
    select({ kind: 'measures', blockId: 'S', partIds: ['P'], from: 0, to: 5 });
    store.getState().redo();
    expect(store.getState().selection).toBeNull();
  });

  it('the palette and the mode change without touching the document or its history', () => {
    const store = loaded();
    const before = store.getState().doc;
    store.getState().setPalette({ rest: true });
    store.getState().setLyricsEvent('x');
    store.getState().setMode('write');
    expect(store.getState()).toMatchObject({ doc: before, mode: 'write', lyricsEventId: null });
    expect(store.getState().palette.rest).toBe(true);
    store.getState().close();
    expect(store.getState().doc).toBeUndefined();
    expect(store.getState().dispatch(writeAt, note(4))).toBe(false);
    expect(store.getState().undo()).toBe(false);
    expect(store.getState().redo()).toBe(false);
  });
});
