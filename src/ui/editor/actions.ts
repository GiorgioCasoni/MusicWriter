/**
 * What the keyboard, the menus and the buttons do to the selection. Each action is one command, so
 * one gesture is one undo step (DOC-7).
 */
import { copyEvents, copyMeasures, clearMeasures, pasteEvents, pasteMeasures } from '../../core/commands/clipboard';
import { insertMeasures, removeMeasures } from '../../core/commands/measures';
import { setEventProperties, type EventProperties } from '../../core/commands/notes';
import { addSpan } from '../../core/commands/structure';
import {
  deleteItems,
  moveNotes,
  type PitchMove,
  setDurations,
  shorterOrLonger,
  toggleTie,
} from '../../core/input/edit';
import { adjacentEvent, eventRun } from '../../core/input/selection';
import { measureDurations, eventOnsets } from '../../core/model/invariants';
import { findScore, locateEvent } from '../../core/model/query';
import type { Duration, MusicDocument, MusicEvent, ScoreBlock, Span } from '../../core/model/schema';
import { editorStore, type Selection } from './store';

const state = () => editorStore.getState();

/** The events of the selection, in time order. */
export function selectedEvents(doc: MusicDocument, selection: Selection | null): MusicEvent[] {
  if (!selection || selection.kind !== 'events') return [];
  return eventRun(doc, selection.anchor, selection.focus);
}

/** The notes the selection points at: the clicked note, or every note of the selected events. */
export function selectedNoteIds(doc: MusicDocument, selection: Selection | null): string[] {
  if (selection?.kind === 'events' && selection.noteId && selection.anchor === selection.focus)
    return [selection.noteId];
  return selectedEvents(doc, selection).flatMap((e) => e.notes.map((n) => n.id));
}

function blockOf(selection: Selection): ScoreBlock | undefined {
  const doc = state().doc;
  return doc ? findScore(doc, selection.blockId) : undefined;
}

const notice = (key: string): void => {
  state().setNotice({ key });
};

export function deleteSelection(): void {
  const { doc, selection, dispatch } = state();
  if (!doc || !selection) return;
  if (selection.kind === 'measures') {
    const block = blockOf(selection);
    const measure = block?.measures[selection.from];
    if (block && measure) {
      dispatch(clearMeasures, {
        blockId: block.id,
        partIds: selection.partIds,
        measureId: measure.id,
        count: selection.to - selection.from + 1,
      });
    }
    return;
  }
  const single = selection.anchor === selection.focus && selection.noteId;
  if (single) dispatch(deleteItems, { noteIds: [selection.noteId ?? ''], eventIds: [] });
  else dispatch(deleteItems, { noteIds: [], eventIds: selectedEvents(doc, selection).map((e) => e.id) });
}

export function copySelection(): boolean {
  const { doc, selection } = state();
  if (!doc || !selection) return false;
  if (selection.kind === 'measures') {
    const block = blockOf(selection);
    const measure = block?.measures[selection.from];
    if (!block || !measure) return false;
    const clip = copyMeasures(doc, {
      blockId: block.id,
      partIds: selection.partIds,
      measureId: measure.id,
      count: selection.to - selection.from + 1,
    });
    if (!clip.ok) {
      state().setNotice({ reason: clip.reason });
      return false;
    }
    state().setClip(clip.value);
    return true;
  }
  const clip = copyEvents(
    doc,
    selectedEvents(doc, selection).map((e) => e.id),
  );
  if (!clip.ok) {
    state().setNotice({ reason: clip.reason });
    return false;
  }
  state().setClip(clip.value);
  return true;
}

export function cutSelection(): void {
  if (copySelection()) deleteSelection();
}

/** Pastes measures at the first selected measure, or events at the start of the selected event. */
export function paste(): void {
  const { doc, selection, clip, dispatch } = state();
  if (!doc || !selection) return;
  if (!clip) {
    notice('notice.emptyClipboard');
    return;
  }
  if (clip.kind === 'measures') {
    const block = blockOf(selection);
    const measureIndex =
      selection.kind === 'measures' ? selection.from : (locateEvent(doc, selection.anchor)?.measureIndex ?? 0);
    const partId = selection.kind === 'measures' ? selection.partIds[0] : locateEvent(doc, selection.anchor)?.part.id;
    const measure = block?.measures[measureIndex];
    if (block && measure && partId) dispatch(pasteMeasures, { blockId: block.id, partId, measureId: measure.id, clip });
    return;
  }
  if (selection.kind !== 'events') {
    notice('notice.pasteNeedsEvent');
    return;
  }
  const first = selectedEvents(doc, selection)[0];
  const l = first && locateEvent(doc, first.id);
  if (!l) return;
  const length = measureDurations(l.block.measures)[l.measureIndex] ?? ([1, 1] as [number, number]);
  const onset = eventOnsets(l.voice, length)[l.eventIndex] ?? ([0, 1] as [number, number]);
  dispatch(pasteEvents, {
    blockId: l.block.id,
    partId: l.part.id,
    measureId: l.block.measures[l.measureIndex]?.id ?? '',
    rowId: l.part.rows[l.rowIndex]?.id ?? '',
    voiceIndex: l.voiceIndex,
    onset,
    clip,
  });
}

export function selectAll(): void {
  const { doc, selection, select } = state();
  const block = selection ? blockOf(selection) : doc?.blocks.find((b): b is ScoreBlock => b.type === 'score');
  if (!block) return;
  select({
    kind: 'measures',
    blockId: block.id,
    partIds: block.parts.map((p) => p.id),
    from: 0,
    to: block.measures.length - 1,
  });
}

export function movePitch(move: PitchMove, delta: number, gesture?: string): void {
  const { doc, selection, dispatch } = state();
  if (!doc) return;
  const noteIds = selectedNoteIds(doc, selection);
  if (noteIds.length > 0) dispatch(moveNotes, { noteIds, move, delta }, gesture);
}

/** ← →: the previous or next event of the voice. */
export function moveSelection(direction: 1 | -1, extend: boolean): void {
  const { doc, selection, select } = state();
  if (!doc || selection?.kind !== 'events') return;
  const next = adjacentEvent(doc, selection.focus, direction);
  if (!next) return;
  select(
    extend
      ? { kind: 'events', blockId: selection.blockId, anchor: selection.anchor, focus: next.id }
      : { kind: 'events', blockId: selection.blockId, anchor: next.id, focus: next.id },
  );
}

/**
 * A duration from the palette: applied to the selected events in select mode (NOT-19), otherwise
 * chosen for writing, which also turns write mode on (interface § 2.2).
 */
export function chooseDuration(duration: Duration): void {
  const { doc, selection, mode, setPalette, setMode, dispatch } = state();
  const events = doc ? selectedEvents(doc, selection).filter((e) => !e.fullMeasureRest) : [];
  if (mode === 'select' && events.length > 0) {
    dispatch(setDurations, { eventIds: events.map((e) => e.id), duration });
    return;
  }
  setPalette({ duration });
  setMode('write');
}

/** + and −: one value shorter or longer; with a selection, for the selected events. */
export function stepDuration(direction: 1 | -1): void {
  const { doc, selection, mode, palette, setPalette, dispatch } = state();
  const events = doc ? selectedEvents(doc, selection).filter((e) => !e.fullMeasureRest) : [];
  if (mode === 'select' && events.length > 0) {
    const first = events[0];
    const duration = first && shorterOrLonger(first.duration, direction);
    if (duration) dispatch(setDurations, { eventIds: events.map((e) => e.id), duration });
    return;
  }
  const duration = shorterOrLonger(palette.duration, direction);
  if (duration) setPalette({ duration });
}

/** One or two dots (NOT-4): on the selected events, or on the duration to write; again takes them off. */
export function toggleDot(count: 1 | 2 = 1): void {
  const { doc, selection, mode, palette, setPalette, dispatch } = state();
  const events = doc ? selectedEvents(doc, selection).filter((e) => !e.fullMeasureRest) : [];
  const flip = (d: Duration): Duration => ({ base: d.base, dots: d.dots === count ? 0 : count });
  if (mode === 'select' && events.length > 0 && events[0]) {
    dispatch(setDurations, { eventIds: events.map((e) => e.id), duration: flip(events[0].duration) });
    return;
  }
  setPalette({ duration: flip(palette.duration) });
}

export function tie(): void {
  const { doc, selection, dispatch } = state();
  if (!doc || selection?.kind !== 'events') {
    notice('notice.selectNote');
    return;
  }
  const single = selection.anchor === selection.focus;
  const args =
    single && selection.noteId ? { eventId: selection.anchor, noteId: selection.noteId } : { eventId: selection.focus };
  dispatch(toggleTie, args);
}

const SPAN_SIDES: Partial<Record<Span['kind'], Span['side']>> = {
  slur: 'auto',
  ottavaUp: 'above',
};

/** A slur, hairpin, ottava or pedal from the first to the last selected event (NOT-8, NOT-13, NOT-22). */
export function spanOnSelection(
  kind: Extract<Span['kind'], 'slur' | 'crescendo' | 'diminuendo' | 'ottavaUp' | 'ottavaDown' | 'pedal'>,
): void {
  const { doc, selection, dispatch } = state();
  if (!doc || selection?.kind !== 'events') {
    notice('notice.selectRange');
    return;
  }
  const events = selectedEvents(doc, selection);
  const first = events[0];
  const last = events[events.length - 1];
  if (!first || !last || first === last) {
    notice('notice.selectRange');
    return;
  }
  dispatch(addSpan, {
    blockId: selection.blockId,
    kind,
    fromEventId: first.id,
    toEventId: last.id,
    side: SPAN_SIDES[kind] ?? 'below',
  });
}

/** Sets the same properties on every selected event that can carry them. */
export function setOnSelectedEvents(properties: EventProperties): void {
  const { doc, selection, dispatch } = state();
  if (!doc) return;
  const events = selectedEvents(doc, selection);
  if (events.length === 0) return;
  dispatch(
    (draft, args: { ids: string[] }, ctx) => {
      for (const id of args.ids) {
        const reason = setEventProperties(draft, { eventId: id, properties }, ctx);
        if (reason) return reason;
      }
      return undefined;
    },
    { ids: events.map((e) => e.id) },
  );
}

/** The measure the selection starts in, for the measure commands and the properties panel. */
export function selectedMeasure(
  doc: MusicDocument,
  selection: Selection | null,
): { block: ScoreBlock; index: number } | undefined {
  if (!selection) return undefined;
  const block = findScore(doc, selection.blockId);
  if (!block) return undefined;
  if (selection.kind === 'measures') return { block, index: selection.from };
  const l = locateEvent(doc, selection.anchor);
  return l ? { block, index: l.measureIndex } : undefined;
}

/** NOT-11: an empty measure before the selected one, or at the end of the first score. */
export function insertMeasure(atEnd: boolean): void {
  const { doc, selection, dispatch } = state();
  if (!doc) return;
  const target = selectedMeasure(doc, selection);
  const block = target?.block ?? doc.blocks.find((b): b is ScoreBlock => b.type === 'score');
  if (!block) return;
  const index = atEnd || !target ? block.measures.length : target.index;
  dispatch(insertMeasures, { blockId: block.id, index, count: 1 });
}

export function deleteMeasures(): void {
  const { doc, selection, dispatch, select } = state();
  if (!doc) return;
  const target = selectedMeasure(doc, selection);
  if (!target) {
    notice('notice.selectMeasure');
    return;
  }
  const count = selection?.kind === 'measures' ? selection.to - selection.from + 1 : 1;
  if (dispatch(removeMeasures, { blockId: target.block.id, index: target.index, count })) select(null);
}
