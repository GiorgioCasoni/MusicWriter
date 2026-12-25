/**
 * Mouse on a page (interface § 2.2–2.3): in write mode the ghost note follows the pointer and a click
 * writes it; in select mode a click selects a note or a measure, Shift extends, a drag on a note moves
 * its pitch (NOT-19) and a drag elsewhere selects an area.
 */
import { tabOnsets, type TabPosition } from '../../core/input/tab';
import { writeAt } from '../../core/input/write';
import { findScore, locateEvent } from '../../core/model/query';
import { writtenDuration } from '../../core/model/time';
import { hitTest, itemAt, nearestOnset } from '../../engraving/hit/hit-map';
import type { EngravedPage, StaffRegion } from '../../engraving/types';
import { movePitch } from '../editor/actions';
import { editorStore } from '../editor/store';
import { placeCursor } from '../editor/tab-actions';
import { computeGhost } from './ghost';
import { auditionChange } from '../playback/playback';
import { pointerStore } from './pointer';
import { textPointerDouble, textPointerDown, textPointerMove, textPointerUp } from '../text/text-pointer';
import {
  lyricsPointerDouble,
  lyricsPointerDown,
  lyricsPointerLeave,
  lyricsPointerMove,
  lyricsPointerUp,
} from '../lyrics/lyrics-input';

interface Press {
  page: number;
  x: number;
  y: number;
  /** A drag that started on a note: the steps already applied and the undo key. */
  pitch?: { lineSpacing: number; applied: number; gesture: string };
  /** The press placed the tablature cursor: nothing else happens on release. */
  tab?: boolean;
  /** The press chose a diagram or a progression measure. */
  item?: boolean;
  moved: boolean;
}

let press: Press | undefined;
let gestures = 0;

/** Page millimetres of a pointer event over the page element. */
export function pointInPage(event: { clientX: number; clientY: number }, element: Element, page: EngravedPage) {
  const rect = element.getBoundingClientRect();
  return {
    x: ((event.clientX - rect.left) / rect.width) * page.widthMm,
    y: ((event.clientY - rect.top) / rect.height) * page.heightMm,
  };
}

const placedRegions = (page: EngravedPage) => page.slices.map((s) => ({ x: s.x, y: s.y, hits: s.slice.hits }));

/**
 * Interface § 2.4.1: a click on a tablature, on a line or on a fret number, puts the cursor on that string
 * at the nearest time position of the chosen voice.
 */
export function tabTarget(page: EngravedPage, x: number, y: number): TabPosition | undefined {
  const editor = editorStore.getState();
  const doc = editor.doc;
  const hit = hitTest(placedRegions(page), x, y);
  const onTab = hit?.kind === 'head' ? hit.region.onTab : hit?.kind === 'staff' && hit.region.tab;
  if (!doc || !onTab) return undefined;
  const tabs = page.slices.map((s) => ({
    x: s.x,
    y: s.y,
    hits: s.slice.hits.filter((h) => h.kind === 'staff' && h.tab),
  }));
  const staff = hitTest(tabs, x, y);
  if (staff?.kind !== 'staff' || staff.string === undefined) return undefined;
  const region = staff.region;
  const placed = page.slices.find((s) => s.slice.hits.includes(region));
  const block = findScore(doc, region.blockId);
  const part = block?.parts.find((p) => p.id === region.partId);
  const measure = block?.measures[region.measureIndex];
  const rowIndex = part?.rows.findIndex((r) => r.id === region.rowId) ?? -1;
  if (!placed || !block || !part || !measure || rowIndex < 0) return undefined;
  const voiceIndex = editor.palette.voice;
  const voice = part.measures[region.measureIndex]?.rows[rowIndex]?.voices[voiceIndex];
  const unit = writtenDuration(editor.palette.duration);
  const onset = nearestOnset(region, tabOnsets(voice, region.length, unit), x - placed.x);
  if (!onset) return undefined;
  return {
    blockId: block.id,
    partId: part.id,
    measureId: measure.id,
    rowId: region.rowId,
    voiceIndex,
    onset,
    string: staff.string,
  };
}

export function pointerMove(page: EngravedPage, x: number, y: number): void {
  const editor = editorStore.getState();
  const doc = editor.doc;
  if (!doc) return;
  if (!press && textPointerMove(page, x, y)) return;
  if (!press && lyricsPointerMove(page, x, y)) {
    if (pointerStore.getState().ghost) pointerStore.setState({ ghost: null });
    return;
  }
  if (press?.tab) return;
  if (press && press.page === page.number) {
    if (Math.hypot(x - press.x, y - press.y) > 0.6) press.moved = true;
    if (press.pitch) {
      const steps = Math.round((press.y - y) / (press.pitch.lineSpacing / 2));
      const delta = steps - press.pitch.applied;
      if (delta !== 0) {
        press.pitch.applied = steps;
        movePitch('step', delta, press.pitch.gesture);
      }
      return;
    }
    if (editor.mode === 'select' && press.moved) {
      pointerStore.setState({ area: { page: page.number, x0: press.x, y0: press.y, x1: x, y1: y } });
      return;
    }
  }
  if (editor.mode !== 'write') {
    if (pointerStore.getState().ghost) pointerStore.setState({ ghost: null });
    return;
  }
  pointerStore.setState({ ghost: computeGhost(doc, page, x, y, editor.palette) ?? null });
}

export function pointerLeave(): void {
  lyricsPointerLeave();
  if (!press) pointerStore.setState({ ghost: null });
}

export function pointerDown(page: EngravedPage, x: number, y: number, shift: boolean): void {
  const editor = editorStore.getState();
  if (!editor.doc) return;
  if (lyricsPointerDown(page, x, y, shift) || textPointerDown(page, x, y, shift)) {
    press = undefined;
    pointerStore.setState({ ghost: null });
    return;
  }
  if (editor.textCaret) editor.setTextCaret(null);
  // The title and credits at the top of the first page open the document's properties (DOC-3).
  const header = page.slices.find(({ slice }) => slice.blockId === 'header');
  if (header && y >= header.y && y <= header.y + header.slice.heightMm) {
    press = undefined;
    editor.chooseDocument(true);
    return;
  }
  if (editor.documentChosen) editor.chooseDocument(false);
  // Anywhere else, the song lets go of its caret, chosen chord and chord field.
  if (editor.lyricsCaret) editor.setLyricsCaret(null);
  if (editor.lyricsChord) editor.selectLyricsChord(null);
  if (editor.lyricsChordField) editor.openLyricsChordField(null);
  press = { page: page.number, x, y, moved: false };
  const item = itemAt(placedRegions(page), x, y);
  if (item) {
    press.item = true;
    pointerStore.setState({ ghost: null });
    editor.focusBlock({ blockId: item.blockId, itemId: item.itemId });
    return;
  }
  if (editor.blockFocus) editor.focusBlock(null);
  const cursor = tabTarget(page, x, y);
  if (cursor) {
    press.tab = true;
    pointerStore.setState({ ghost: null });
    placeCursor(cursor);
    return;
  }
  if (editor.tabCursor) placeCursor(null);
  if (editor.mode !== 'select') return;
  const hit = hitTest(placedRegions(page), x, y);
  if (hit?.kind !== 'head') return;
  const { eventId, noteIndex, blockId } = hit.region;
  const selection = editor.selection;
  if (shift && selection?.kind === 'events' && selection.blockId === blockId) {
    editor.select({ kind: 'events', blockId, anchor: selection.anchor, focus: eventId });
    return;
  }
  const event = locateEvent(editor.doc, eventId)?.event;
  const noteId = noteIndex !== undefined ? event?.notes[noteIndex]?.id : undefined;
  editor.select({ kind: 'events', blockId, anchor: eventId, focus: eventId, ...(noteId ? { noteId } : {}) });
  if (event?.type === 'notes' && !hit.region.onTab) {
    const staff = staffAt(page, x, y);
    gestures += 1;
    press.pitch = { lineSpacing: staff?.lineSpacing ?? 1.6, applied: 0, gesture: `drag-${String(gestures)}` };
  }
}

function staffAt(page: EngravedPage, x: number, y: number): StaffRegion | undefined {
  const hit = hitTest(
    page.slices.map((s) => ({ x: s.x, y: s.y, hits: s.slice.hits.filter((h) => h.kind === 'staff') })),
    x,
    y,
  );
  return hit?.kind === 'staff' ? hit.region : undefined;
}

export function pointerUp(page: EngravedPage, x: number, y: number, shift: boolean): void {
  if (lyricsPointerUp(page, x, y) || textPointerUp()) return;
  const editor = editorStore.getState();
  const current = press;
  press = undefined;
  const area = pointerStore.getState().area;
  if (area) pointerStore.setState({ area: null });
  if (!editor.doc || !current || current.page !== page.number || current.tab || current.item) return;
  if (editor.mode === 'write') {
    if (current.moved) return;
    const ghost = computeGhost(editor.doc, page, x, y, editor.palette);
    if (!ghost) return;
    if (!ghost.valid) {
      if (ghost.reason) editor.setNotice({ reason: ghost.reason });
      return;
    }
    if (editor.dispatch(writeAt, ghost.args)) {
      const after = editorStore.getState().doc;
      if (after) auditionChange(editor.doc, after);
      pointerStore.setState({ confirmed: ghost, ghost: null });
      // Accidentals, courtesy and tuplets apply to one click.
      editor.setPalette({ accidental: null, courtesy: false, tuplet: false });
    }
    return;
  }
  if (current.pitch) return;
  if (area) {
    selectArea(page, area.x0, area.y0, x, y);
    return;
  }
  const hit = hitTest(placedRegions(page), x, y);
  if (hit?.kind === 'head') return;
  if (hit?.kind !== 'staff') {
    editor.select(null);
    return;
  }
  const { region } = hit;
  const selection = editor.selection;
  if (shift && selection?.kind === 'measures' && selection.blockId === region.blockId) {
    const partIds = selection.partIds.includes(region.partId)
      ? selection.partIds
      : [...selection.partIds, region.partId];
    editor.select({
      kind: 'measures',
      blockId: region.blockId,
      partIds,
      from: Math.min(selection.from, region.measureIndex),
      to: Math.max(selection.to, region.measureIndex),
    });
    return;
  }
  editor.select({
    kind: 'measures',
    blockId: region.blockId,
    partIds: [region.partId],
    from: region.measureIndex,
    to: region.measureIndex,
  });
}

/** The measures of every staff that the rectangle touches. */
function selectArea(page: EngravedPage, x0: number, y0: number, x1: number, y1: number): void {
  const editor = editorStore.getState();
  const [left, right] = [Math.min(x0, x1), Math.max(x0, x1)];
  const [top, bottom] = [Math.min(y0, y1), Math.max(y0, y1)];
  const touched: StaffRegion[] = [];
  for (const { slice, x, y } of page.slices) {
    for (const hit of slice.hits) {
      if (hit.kind !== 'staff') continue;
      const b = { x: x + hit.bounds.x, y: y + hit.bounds.y, w: hit.bounds.w, h: hit.bounds.h };
      if (b.x <= right && b.x + b.w >= left && b.y <= bottom && b.y + b.h >= top) touched.push(hit);
    }
  }
  const first = touched[0];
  if (!first) {
    editor.select(null);
    return;
  }
  const same = touched.filter((h) => h.blockId === first.blockId);
  editor.select({
    kind: 'measures',
    blockId: first.blockId,
    partIds: [...new Set(same.map((h) => h.partId))],
    from: Math.min(...same.map((h) => h.measureIndex)),
    to: Math.max(...same.map((h) => h.measureIndex)),
  });
}

/**
 * A double click opens what is under the pointer for editing (interface § 2.5): a diagram in the chord
 * dialog, a progression measure in its text field, a note with a chord symbol in the chord dialog.
 */
export function pointerDouble(page: EngravedPage, x: number, y: number): void {
  const editor = editorStore.getState();
  const doc = editor.doc;
  if (!doc) return;
  if (lyricsPointerDouble(page, x, y) || textPointerDouble(page, x, y)) return;
  const item = itemAt(placedRegions(page), x, y);
  if (item) {
    const block = doc.blocks.find((b) => b.id === item.blockId);
    if (block?.type === 'diagrams') editor.openChordDialog({ kind: 'diagram', blockId: block.id, itemId: item.itemId });
    if (block?.type === 'progression') editor.editProgression({ blockId: block.id, measureId: item.itemId });
    return;
  }
  const hit = hitTest(placedRegions(page), x, y);
  if (hit?.kind === 'head' && editor.mode === 'select' && locateEvent(doc, hit.region.eventId)?.event.chord) {
    editor.openChordDialog({ kind: 'event', eventId: hit.region.eventId });
  }
}
