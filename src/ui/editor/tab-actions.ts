/**
 * What the keys do on a tablature (interface § 2.4): digits write frets, arrows move the cursor or the
 * note, letters add techniques. Each key is one command, so one undo step (DOC-7); the two digits of one
 * fret share a gesture key and make one step together.
 */
import { insertMeasures } from '../../core/commands/measures';
import {
  moveToString,
  type NoteTechnique,
  toggleEventSpan,
  toggleNoteSpan,
  toggleNoteTechnique,
} from '../../core/commands/fretted';
import { deleteItems, toggleTie } from '../../core/input/edit';
import { eventAtCursor, noteAtCursor, stepCursor, type TabPosition, typedFret, writeFret } from '../../core/input/tab';
import { findScore, locateNote } from '../../core/model/query';
import { writtenDuration } from '../../core/model/time';
import { auditionChange } from '../playback/playback';
import { editorStore } from './store';

const state = () => editorStore.getState();
let gestures = 0;

/** The selection follows the cursor, so that the properties panel shows the note under it. */
function followCursor(): void {
  const { doc, tabCursor, select } = state();
  if (!doc || !tabCursor) return;
  const event = eventAtCursor(doc, tabCursor);
  const note = noteAtCursor(doc, tabCursor);
  if (event && event.type !== 'space') {
    select({
      kind: 'events',
      blockId: tabCursor.blockId,
      anchor: event.id,
      focus: event.id,
      ...(note ? { noteId: note.id } : {}),
    });
  } else select(null);
}

export function placeCursor(cursor: TabPosition | null): void {
  state().setTabCursor(cursor);
  if (cursor) followCursor();
}

const place = (c: TabPosition): string => JSON.stringify([c.partId, c.measureId, c.voiceIndex, c.onset, c.string]);

/** TAB-2, TAB-3: a digit at the cursor. A refused fret is not written and the cursor turns red. */
export function typeDigit(digit: number, now = performance.now()): void {
  const { doc, tabCursor, pendingDigit, palette, dispatch, setPendingDigit, setCursorRefused } = state();
  if (!doc || !tabCursor) return;
  const here = place(tabCursor);
  const { fret, combined } = typedFret(pendingDigit, digit, now, here);
  const gesture = combined && pendingDigit ? pendingDigit.gesture : `fret-${String(++gestures)}`;
  const ok = dispatch(writeFret, { ...tabCursor, fret, duration: palette.duration }, gesture);
  const after = state().doc;
  if (ok && after) auditionChange(doc, after);
  setCursorRefused(!ok);
  setPendingDigit(ok && !combined ? { digit, at: now, place: here, gesture } : null);
  if (ok) followCursor();
}

/** ↑ ↓: the string above or below (TAB-4). */
export function changeString(delta: 1 | -1): void {
  const { doc, tabCursor } = state();
  if (!doc || !tabCursor) return;
  const block = findScore(doc, tabCursor.blockId);
  const part = block?.parts.find((p) => p.id === tabCursor.partId);
  const strings = doc.instruments.find((i) => i.id === part?.instrumentId)?.fretted?.tuning.length ?? 1;
  const string = Math.min(strings, Math.max(1, tabCursor.string + delta));
  placeCursor({ ...tabCursor, string });
}

/** ← →: the previous or next position; past the end of the last measure, a new measure (TAB-4). */
export function moveCursor(direction: 1 | -1): void {
  const { doc, tabCursor, palette, dispatch } = state();
  if (!doc || !tabCursor) return;
  const next = stepCursor(doc, tabCursor, direction, writtenDuration(palette.duration));
  if (next === undefined) return;
  if (next !== 'append') {
    placeCursor(next);
    return;
  }
  const block = findScore(doc, tabCursor.blockId);
  if (!block || !dispatch(insertMeasures, { blockId: block.id, index: block.measures.length, count: 1 })) return;
  const added = findScore(state().doc ?? doc, block.id)?.measures.at(-1);
  if (added) placeCursor({ ...tabCursor, measureId: added.id, onset: [0, 1] });
}

function noteHere() {
  const { doc, tabCursor } = state();
  return doc && tabCursor ? noteAtCursor(doc, tabCursor) : undefined;
}

function needNote(): string | undefined {
  const note = noteHere();
  if (!note) state().setNotice({ key: 'notice.noNoteAtCursor' });
  return note?.id;
}

/** Canc: the note under the cursor goes; the last note of an event leaves a rest (TAB-4). */
export function deleteAtCursor(): void {
  const noteId = needNote();
  if (noteId && state().dispatch(deleteItems, { noteIds: [noteId], eventIds: [] })) followCursor();
}

/** Alt + ↑ ↓: the same sound on the string above or below (TAB-10). */
export function moveNoteToString(direction: 1 | -1): void {
  const { tabCursor, dispatch } = state();
  const noteId = needNote();
  if (!noteId || !tabCursor) return;
  if (!dispatch(moveToString, { noteId, direction })) return;
  // The cursor follows the note to its new string.
  const doc = state().doc;
  const string = doc ? locateNote(doc, noteId)?.note.string : undefined;
  if (string !== undefined) placeCursor({ ...tabCursor, string });
}

export type TabTechnique = NoteTechnique | 'hammerPull' | 'slide' | 'palmMute' | 'letRing';

/** H S B V P X L G A on the note under the cursor (TAB-8, interface § 2.4.5). */
export function technique(kind: TabTechnique): void {
  const { doc, tabCursor, dispatch } = state();
  if (!doc || !tabCursor) return;
  if (kind === 'palmMute' || kind === 'letRing') {
    const event = eventAtCursor(doc, tabCursor);
    if (event?.type !== 'notes') {
      state().setNotice({ key: 'notice.noNoteAtCursor' });
      return;
    }
    dispatch(toggleEventSpan, { eventId: event.id, kind });
    return;
  }
  const noteId = needNote();
  if (!noteId) return;
  if (kind === 'hammerPull' || kind === 'slide') dispatch(toggleNoteSpan, { noteId, kind });
  else dispatch(toggleNoteTechnique, { noteId, technique: kind });
}

/** T: tie the note under the cursor to the same note in the next event (NOT-8). */
export function tieAtCursor(): void {
  const { doc, tabCursor, dispatch } = state();
  const noteId = needNote();
  const event = doc && tabCursor ? eventAtCursor(doc, tabCursor) : undefined;
  if (noteId && event) dispatch(toggleTie, { eventId: event.id, noteId });
}

/** The letters of § 2.4.5, plus G (ghost note) and A (harmonic). */
export const TECHNIQUE_KEYS: Record<string, TabTechnique> = {
  h: 'hammerPull',
  s: 'slide',
  b: 'bend',
  v: 'vibrato',
  p: 'palmMute',
  x: 'dead',
  l: 'letRing',
  g: 'ghost',
  a: 'harmonic',
};
