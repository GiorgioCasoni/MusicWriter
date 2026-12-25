/**
 * State of the editor (architecture § 3.4): the document and its history, and apart from them the
 * selection, the mode and the palette, which never enter the file or the history.
 * Every change to the document goes through `dispatch`, which runs a command of `src/core/commands`.
 */
import { createStore } from 'zustand/vanilla';
import { useStore } from 'zustand';
import type { Clip } from '../../core/commands/clipboard';
import { type Command, InvariantError, run } from '../../core/commands/run';
import { canRedo, canUndo, emptyHistory, type History, record, redo, undo } from '../../core/history/history';
import { createIdGenerator, type IdGenerator } from '../../core/ids';
import type { ChosenAccidental } from '../../core/input/staff';
import type { PendingDigit, TabPosition } from '../../core/input/tab';
import { locateEvent, locateNote } from '../../core/model/query';
import type { Duration, MusicDocument } from '../../core/model/schema';
import type { Reason } from '../../core/result';
import { isAnchorBoundary } from '../../core/model/invariants';
import { lyricsLines, type LyricsPosition } from '../../core/commands/lyrics';

export type Mode = 'select' | 'write';

export interface TupletRatio {
  actual: number;
  normal: number;
}

export interface Palette {
  duration: Duration;
  rest: boolean;
  /** One-shot: applies to the next note written, then returns to the key signature. */
  accidental: ChosenAccidental;
  courtesy: boolean;
  /** One-shot: the next click starts a tuplet of this ratio. */
  tuplet: boolean;
  ratio: TupletRatio;
  /** NOT-22: clicks on notes add grace notes before them, until turned off. */
  grace: 'acciaccatura' | 'appoggiatura' | null;
  /** 0 = voice 1. */
  voice: number;
  /** Verse that the syllable editor writes (NOT-16). */
  verse: number;
}

/**
 * What is selected (NOT-18): a run of events in one voice, from `anchor` to `focus` (one event when they
 * are equal; `noteId` when a single note was clicked), or a range of measures of some parts.
 */
export type Selection =
  | { kind: 'events'; blockId: string; anchor: string; focus: string; noteId?: string }
  | { kind: 'measures'; blockId: string; partIds: string[]; from: number; to: number };

/** In a diagrams or progression block: the block, and the diagram or measure chosen in it. */
export interface BlockFocus {
  blockId: string;
  itemId?: string;
}

/** What the chord dialog writes to when the user confirms (interface § 2.5). */
export type ChordTarget =
  | { kind: 'event'; eventId: string }
  | { kind: 'newDiagram'; blockId: string }
  | { kind: 'diagram'; blockId: string; itemId: string }
  | { kind: 'progression'; blockId: string; measureId: string; chordIndex: number }
  | { kind: 'lyrics'; blockId: string; chordId: string };

/** The text caret of a song: the selection runs from `anchor` to `focus`, equal when empty. */
export interface LyricsCaret {
  blockId: string;
  anchor: LyricsPosition;
  focus: LyricsPosition;
}

/** The caret of a free text block: offsets in its text, the selection from `anchor` to `focus`. */
export interface TextCaret {
  blockId: string;
  anchor: number;
  focus: number;
}

/** The field where a chord over lyrics is typed: a new one at `at`, or the chord `chordId`. */
export interface LyricsChordField {
  blockId: string;
  lineId: string;
  at: number;
  chordId?: string;
}

/** A message in the status bar: a refused change, a translated key, or a text already translated. */
export type Notice = { reason: Reason } | { key: string; values?: Record<string, string | number> } | { text: string };

export interface EditorState {
  doc: MusicDocument | undefined;
  /** File name without extension, or empty for a new document. */
  name: string;
  /** The main process knows a file for this document: Save writes there without asking. */
  hasFile: boolean;
  /** The document as last opened or saved: anything else is unsaved (DOC-9). */
  saved: MusicDocument | undefined;
  history: History;
  ids: IdGenerator;
  mode: Mode;
  palette: Palette;
  selection: Selection | null;
  notice: Notice | null;
  /** The event whose syllable is being written, if the syllable editor is open. */
  lyricsEventId: string | null;
  clip: Clip | null;
  /** The tablature cursor (interface § 2.4): a string at a time position, or none. */
  tabCursor: TabPosition | null;
  /** A first fret digit waiting for a second one (TAB-2), with the undo gesture both share. */
  pendingDigit: (PendingDigit & { gesture: string }) | null;
  /** The last fret typed was refused: the cursor turns red until the next key (TAB-3). */
  cursorRefused: boolean;
  /** A diagrams or progression block chosen on the page or in the block list; excludes `selection`. */
  blockFocus: BlockFocus | null;
  /** The chord dialog, open for this target. */
  chordDialog: ChordTarget | null;
  /** The progression measure whose chords are being typed on the page. */
  progressionEditing: { blockId: string; measureId: string } | null;
  /** The caret in a song; excludes `selection`, `blockFocus` and `lyricsChord`. */
  lyricsCaret: LyricsCaret | null;
  textCaret: TextCaret | null;
  /** The document itself is chosen (DOC-3): the properties show its header and page. */
  documentChosen: boolean;
  /** A chord over lyrics chosen with a click (interface § 2.6). */
  lyricsChord: { blockId: string; chordId: string } | null;
  lyricsChordField: LyricsChordField | null;
}

/** Arrow properties: actions are taken out of the state and called on their own. */
export interface EditorActions {
  load: (doc: MusicDocument, name: string, hasFile: boolean) => void;
  close: () => void;
  /** Runs a command; one gesture key groups consecutive commands into one undo step. */
  dispatch: <A>(command: Command<A>, args: A, gesture?: string) => boolean;
  undo: () => boolean;
  redo: () => boolean;
  setMode: (mode: Mode) => void;
  setPalette: (patch: Partial<Palette>) => void;
  select: (selection: Selection | null) => void;
  setNotice: (notice: Notice | null) => void;
  setLyricsEvent: (eventId: string | null) => void;
  setClip: (clip: Clip | null) => void;
  setTabCursor: (cursor: TabPosition | null) => void;
  setPendingDigit: (pending: EditorState['pendingDigit']) => void;
  setCursorRefused: (refused: boolean) => void;
  focusBlock: (focus: BlockFocus | null) => void;
  openChordDialog: (target: ChordTarget | null) => void;
  editProgression: (measure: EditorState['progressionEditing']) => void;
  setLyricsCaret: (caret: LyricsCaret | null) => void;
  setTextCaret: (caret: TextCaret | null) => void;
  chooseDocument: (chosen: boolean) => void;
  selectLyricsChord: (chord: EditorState['lyricsChord']) => void;
  openLyricsChordField: (field: LyricsChordField | null) => void;
  markSaved: (name: string) => void;
}

export type Editor = EditorState & EditorActions;

export const DEFAULT_PALETTE: Palette = {
  duration: { base: 4, dots: 0 },
  rest: false,
  accidental: null,
  courtesy: false,
  tuplet: false,
  ratio: { actual: 3, normal: 2 },
  grace: null,
  voice: 0,
  verse: 1,
};

const blank = (): EditorState => ({
  doc: undefined,
  name: '',
  hasFile: false,
  saved: undefined,
  history: emptyHistory(),
  ids: { next: (prefix) => prefix },
  mode: 'select',
  palette: { ...DEFAULT_PALETTE },
  selection: null,
  notice: null,
  lyricsEventId: null,
  clip: null,
  tabCursor: null,
  pendingDigit: null,
  cursorRefused: false,
  blockFocus: null,
  chordDialog: null,
  progressionEditing: null,
  lyricsCaret: null,
  textCaret: null,
  documentChosen: false,
  lyricsChord: null,
  lyricsChordField: null,
});

/** A caret on a line that no longer exists is dropped; one past the end of its line is brought back. */
function caretStillValid(doc: MusicDocument, caret: LyricsCaret | null): LyricsCaret | null {
  if (!caret) return null;
  const block = doc.blocks.find((b) => b.id === caret.blockId);
  if (block?.type !== 'lyrics') return null;
  const lines = lyricsLines(block);
  const fix = (p: LyricsPosition): LyricsPosition | undefined => {
    const line = lines.find((l) => l.line.id === p.lineId)?.line;
    if (!line) return undefined;
    let at = Math.min(p.at, line.text.length);
    while (at > 0 && !isAnchorBoundary(line.text, at)) at -= 1;
    return { lineId: p.lineId, at };
  };
  const focus = fix(caret.focus);
  if (!focus) return null;
  return { blockId: caret.blockId, anchor: fix(caret.anchor) ?? focus, focus };
}

/** A caret in a text block that is gone is dropped; offsets past the end of the text come back. */
function textCaretStillValid(doc: MusicDocument, caret: TextCaret | null): TextCaret | null {
  if (!caret) return null;
  const block = doc.blocks.find((b) => b.id === caret.blockId);
  if (block?.type !== 'text') return null;
  const fix = (at: number): number => {
    let back = Math.min(at, block.text.length);
    while (back > 0 && !isAnchorBoundary(block.text, back)) back -= 1;
    return back;
  };
  return { blockId: caret.blockId, anchor: fix(caret.anchor), focus: fix(caret.focus) };
}

function chordStillValid(doc: MusicDocument, chord: EditorState['lyricsChord']): EditorState['lyricsChord'] {
  if (!chord) return null;
  const block = doc.blocks.find((b) => b.id === chord.blockId);
  if (block?.type !== 'lyrics') return null;
  return lyricsLines(block).some((l) => l.line.chords.some((c) => c.id === chord.chordId)) ? chord : null;
}

/** A block focus whose block or item no longer exists is dropped. */
function focusStillValid(doc: MusicDocument, focus: BlockFocus | null): BlockFocus | null {
  if (!focus) return null;
  const block = doc.blocks.find((b) => b.id === focus.blockId);
  if (!block) return null;
  if (focus.itemId === undefined) return focus;
  const items: { id: string }[] =
    block.type === 'diagrams' ? block.items : block.type === 'progression' ? block.measures : [];
  return items.some((i) => i.id === focus.itemId) ? focus : { blockId: focus.blockId };
}

/** A cursor whose measure or part no longer exists (after undo, for example) is dropped. */
function cursorStillValid(doc: MusicDocument, cursor: TabPosition | null): TabPosition | null {
  if (!cursor) return null;
  const block = doc.blocks.find((b) => b.id === cursor.blockId);
  if (block?.type !== 'score' || !block.measures.some((m) => m.id === cursor.measureId)) return null;
  const part = block.parts.find((p) => p.id === cursor.partId);
  const strings = doc.instruments.find((i) => i.id === part?.instrumentId)?.fretted?.tuning.length ?? 0;
  if (!part || part.view === 'staff' || !part.rows.some((r) => r.id === cursor.rowId)) return null;
  return cursor.string <= strings ? cursor : { ...cursor, string: strings };
}

/** A selection whose events or notes no longer exist (after undo, for example) is dropped. */
function stillValid(doc: MusicDocument, selection: Selection | null): Selection | null {
  if (!selection) return null;
  if (selection.kind === 'measures') {
    const block = doc.blocks.find((b) => b.id === selection.blockId);
    if (block?.type !== 'score' || selection.to >= block.measures.length) return null;
    return selection.partIds.every((id) => block.parts.some((p) => p.id === id)) ? selection : null;
  }
  if (!locateEvent(doc, selection.anchor) || !locateEvent(doc, selection.focus)) return null;
  if (selection.noteId && !locateNote(doc, selection.noteId)) {
    const rest: Selection = { ...selection };
    delete rest.noteId;
    return rest;
  }
  return selection;
}

export function createEditorStore() {
  return createStore<Editor>()((set, get) => ({
    ...blank(),
    load: (doc, name, hasFile) => {
      set({ ...blank(), doc, name, hasFile, saved: doc, ids: createIdGenerator(doc), clip: get().clip });
    },
    close: () => {
      set(blank());
    },
    dispatch: (command, args, gesture) => {
      const { doc, history, ids } = get();
      if (!doc) return false;
      let result;
      try {
        result = run(doc, command, args, { ids });
      } catch (error) {
        // A broken rule is a bug in a command: the document stays as it was.
        if (!(error instanceof InvariantError)) throw error;
        console.error(error);
        set({ notice: { key: 'notice.internal' } });
        return false;
      }
      if (!result.ok) {
        set({ notice: { reason: result.reason } });
        return false;
      }
      const next = result.value.doc;
      set({
        doc: next,
        history: record(history, result.value, gesture),
        selection: stillValid(next, get().selection),
        blockFocus: focusStillValid(next, get().blockFocus),
        lyricsCaret: caretStillValid(next, get().lyricsCaret),
        textCaret: textCaretStillValid(next, get().textCaret),
        lyricsChord: chordStillValid(next, get().lyricsChord),
        tabCursor: cursorStillValid(next, get().tabCursor),
        notice: null,
      });
      return true;
    },
    undo: () => {
      const { doc, history } = get();
      if (!doc || !canUndo(history)) return false;
      const back = undo(history, doc);
      if (!back) return false;
      set({
        doc: back.doc,
        history: back.history,
        selection: stillValid(back.doc, get().selection),
        blockFocus: focusStillValid(back.doc, get().blockFocus),
        lyricsCaret: caretStillValid(back.doc, get().lyricsCaret),
        textCaret: textCaretStillValid(back.doc, get().textCaret),
        lyricsChord: chordStillValid(back.doc, get().lyricsChord),
        tabCursor: cursorStillValid(back.doc, get().tabCursor),
        pendingDigit: null,
        notice: null,
      });
      return true;
    },
    redo: () => {
      const { doc, history } = get();
      if (!doc || !canRedo(history)) return false;
      const forward = redo(history, doc);
      if (!forward) return false;
      set({
        doc: forward.doc,
        history: forward.history,
        selection: stillValid(forward.doc, get().selection),
        blockFocus: focusStillValid(forward.doc, get().blockFocus),
        lyricsCaret: caretStillValid(forward.doc, get().lyricsCaret),
        textCaret: textCaretStillValid(forward.doc, get().textCaret),
        lyricsChord: chordStillValid(forward.doc, get().lyricsChord),
        tabCursor: cursorStillValid(forward.doc, get().tabCursor),
        pendingDigit: null,
        notice: null,
      });
      return true;
    },
    setMode: (mode) => {
      set({ mode, lyricsEventId: null });
    },
    setPalette: (patch) => {
      set({ palette: { ...get().palette, ...patch } });
    },
    select: (selection) => {
      set(
        selection
          ? {
              selection,
              blockFocus: null,
              documentChosen: false,
              lyricsCaret: null,
              textCaret: null,
              lyricsChord: null,
            }
          : { selection },
      );
    },
    focusBlock: (blockFocus) => {
      set(
        blockFocus
          ? {
              blockFocus,
              selection: null,
              documentChosen: false,
              tabCursor: null,
              lyricsCaret: null,
              textCaret: null,
              lyricsChord: null,
            }
          : { blockFocus },
      );
    },
    openChordDialog: (chordDialog) => {
      set({ chordDialog });
    },
    editProgression: (progressionEditing) => {
      set({ progressionEditing });
    },
    setLyricsCaret: (lyricsCaret) => {
      set(
        lyricsCaret
          ? {
              lyricsCaret,
              textCaret: null,
              documentChosen: false,
              lyricsChord: null,
              selection: null,
              blockFocus: null,
              tabCursor: null,
            }
          : { lyricsCaret },
      );
    },
    chooseDocument: (documentChosen) => {
      set(
        documentChosen
          ? {
              documentChosen,
              selection: null,
              blockFocus: null,
              tabCursor: null,
              lyricsCaret: null,
              textCaret: null,
              lyricsChord: null,
            }
          : { documentChosen },
      );
    },
    setTextCaret: (textCaret) => {
      set(
        textCaret
          ? {
              textCaret,
              lyricsCaret: null,
              documentChosen: false,
              lyricsChord: null,
              selection: null,
              blockFocus: null,
              tabCursor: null,
            }
          : { textCaret },
      );
    },
    selectLyricsChord: (lyricsChord) => {
      set(
        lyricsChord
          ? {
              lyricsChord,
              lyricsCaret: null,
              documentChosen: false,
              textCaret: null,
              selection: null,
              blockFocus: null,
              tabCursor: null,
            }
          : { lyricsChord },
      );
    },
    openLyricsChordField: (lyricsChordField) => {
      set({ lyricsChordField });
    },
    setNotice: (notice) => {
      set({ notice });
    },
    setLyricsEvent: (lyricsEventId) => {
      set({ lyricsEventId });
    },
    setClip: (clip) => {
      set({ clip });
    },
    setTabCursor: (tabCursor) => {
      set({ tabCursor, pendingDigit: null, cursorRefused: false });
    },
    setPendingDigit: (pendingDigit) => {
      set({ pendingDigit });
    },
    setCursorRefused: (cursorRefused) => {
      set({ cursorRefused });
    },
    markSaved: (name) => {
      set({ saved: get().doc, name, hasFile: true });
    },
  }));
}

export type EditorStore = ReturnType<typeof createEditorStore>;

export const editorStore = createEditorStore();

export function useEditor<T>(selector: (state: Editor) => T): T {
  return useStore(editorStore, selector);
}

/** Last answer per document version: the comparison runs once per change, not on every render. */
const dirtyCache = new WeakMap<MusicDocument, { saved: MusicDocument | undefined; dirty: boolean }>();

/**
 * Unsaved changes (DOC-9): the document differs from the one last opened or saved. Undoing back to the
 * saved state gives a new object with the same content, which is not a change.
 */
export function isDirty(state: EditorState): boolean {
  const { doc, saved } = state;
  if (!doc) return false;
  if (doc === saved) return false;
  const cached = dirtyCache.get(doc);
  if (cached && cached.saved === saved) return cached.dirty;
  const dirty = !saved || JSON.stringify(doc) !== JSON.stringify(saved);
  dirtyCache.set(doc, { saved, dirty });
  return dirty;
}
