/** Lyrics text with chords anchored to characters (data model § 4.6, LYR-3). */
import { isAnchorBoundary } from '../model/invariants';
import type { ChordAnchor, LyricsBlock, MusicDocument } from '../model/schema';
import { type Command, type CommandContext, refuse } from './run';

const graphemes = new Intl.Segmenter('en', { granularity: 'grapheme' });

/** The first grapheme boundary at or after `at`; past the end every position is allowed. */
function boundaryFrom(text: string, at: number): number {
  if (at >= text.length) return at;
  for (const { index } of graphemes.segment(text)) if (index >= at) return index;
  return text.length;
}

/** The first allowed position strictly after `at`. */
const boundaryAfter = (text: string, at: number): number => boundaryFrom(text, at + 1);

/** Snaps every chord to a boundary and moves a chord that lands on another one forwards: none is lost. */
function settle(text: string, chords: ChordAnchor[]): void {
  let previous = -1;
  for (const chord of chords) {
    let at = boundaryFrom(text, chord.at);
    if (at <= previous) at = boundaryAfter(text, previous);
    chord.at = at;
    previous = at;
  }
}

/** § 4.6: where a chord at `at` goes when [start, end) of the text becomes `length` characters. */
export function moveAnchor(at: number, start: number, end: number, length: number): number {
  if (at < start) return at;
  if (at >= end) return at + length - (end - start);
  return start + length;
}

function findLine(doc: MusicDocument, blockId: string, lineId: string) {
  const block = doc.blocks.find((b): b is LyricsBlock => b.id === blockId && b.type === 'lyrics') ?? refuse('notFound');
  for (const section of block.sections) {
    const index = section.lines.findIndex((l) => l.id === lineId);
    const line = section.lines[index];
    if (line) return { block, section, index, line };
  }
  return refuse('notFound');
}

interface LineArgs {
  blockId: string;
  lineId: string;
}

const LINE_BREAKS = [10, 13, 0x2028, 0x2029].map((c) => String.fromCharCode(c));
const hasLineBreak = (text: string): boolean => LINE_BREAKS.some((c) => text.includes(c));

/** Replaces [start, end) of a line with `text`; the chords follow the characters they sit on. */
export const editLyricsText: Command<LineArgs & { start: number; end: number; text: string }> = (doc, args) => {
  const { line } = findLine(doc, args.blockId, args.lineId);
  const { start, end, text } = args;
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end < start || end > line.text.length) {
    refuse('invalidArguments');
  }
  if (!isAnchorBoundary(line.text, start) || !isAnchorBoundary(line.text, end)) refuse('notAnchorBoundary');
  if (hasLineBreak(text)) refuse('lineBreakInText');
  line.text = line.text.slice(0, start) + text + line.text.slice(end);
  for (const chord of line.chords) chord.at = moveAnchor(chord.at, start, end, text.length);
  settle(line.text, line.chords);
  return undefined;
};

/** Enter: the text and the chords from `at` on go to a new line below. */
export const splitLyricsLine: Command<LineArgs & { at: number }> = (doc, args, ctx: CommandContext) => {
  const { section, index, line } = findLine(doc, args.blockId, args.lineId);
  const { at } = args;
  if (!Number.isInteger(at) || at < 0 || at > line.text.length) refuse('invalidArguments');
  if (!isAnchorBoundary(line.text, at)) refuse('notAnchorBoundary');
  const moved = line.chords.filter((c) => c.at >= at).map((c) => ({ ...c, at: c.at - at }));
  section.lines.splice(index + 1, 0, { id: ctx.ids.next('l'), text: line.text.slice(at), chords: moved });
  line.text = line.text.slice(0, at);
  line.chords = line.chords.filter((c) => c.at < at);
  return undefined;
};

/** Joins a line with the next one of its section; the chords of the second keep their characters. */
export const mergeLyricsLines: Command<LineArgs> = (doc, args) => {
  const { section, index, line } = findLine(doc, args.blockId, args.lineId);
  const next = section.lines[index + 1] ?? refuse('notFound');
  const offset = line.text.length;
  line.chords = [...line.chords, ...next.chords.map((c) => ({ ...c, at: c.at + offset }))];
  line.text += next.text;
  settle(line.text, line.chords);
  section.lines.splice(index + 1, 1);
  return undefined;
};

const checkShape = (doc: MusicDocument, shapeId: string | undefined): void => {
  if (shapeId !== undefined && !doc.shapes.some((s) => s.id === shapeId)) refuse('unknownShape');
};

export const addChordAnchor: Command<LineArgs & { at: number; symbol: string; shapeId?: string }> = (
  doc,
  args,
  ctx,
) => {
  const { line } = findLine(doc, args.blockId, args.lineId);
  if (!Number.isInteger(args.at) || args.at < 0 || args.symbol.length === 0) refuse('invalidArguments');
  if (!isAnchorBoundary(line.text, args.at)) refuse('notAnchorBoundary');
  if (line.chords.some((c) => c.at === args.at)) refuse('chordExists');
  checkShape(doc, args.shapeId);
  const chord: ChordAnchor = { id: ctx.ids.next('c'), at: args.at, symbol: args.symbol };
  if (args.shapeId !== undefined) chord.shapeId = args.shapeId;
  line.chords.push(chord);
  line.chords.sort((a, b) => a.at - b.at);
  return undefined;
};

function findChord(doc: MusicDocument, blockId: string, chordId: string) {
  const block = doc.blocks.find((b): b is LyricsBlock => b.id === blockId && b.type === 'lyrics') ?? refuse('notFound');
  for (const section of block.sections) {
    for (const line of section.lines) {
      const chord = line.chords.find((c) => c.id === chordId);
      if (chord) return { line, chord };
    }
  }
  return refuse('notFound');
}

/** LYR-4: a chord dragged along its line, or to another line of the song (`lineId`). */
export const moveChordAnchor: Command<{ blockId: string; chordId: string; at: number; lineId?: string }> = (
  doc,
  args,
) => {
  const { line, chord } = findChord(doc, args.blockId, args.chordId);
  const target = args.lineId === undefined ? line : findLine(doc, args.blockId, args.lineId).line;
  if (!Number.isInteger(args.at) || args.at < 0) refuse('invalidArguments');
  if (!isAnchorBoundary(target.text, args.at)) refuse('notAnchorBoundary');
  if (target.chords.some((c) => c !== chord && c.at === args.at)) refuse('chordExists');
  chord.at = args.at;
  if (target !== line) {
    line.chords.splice(line.chords.indexOf(chord), 1);
    target.chords.push(chord);
  }
  target.chords.sort((a, b) => a.at - b.at);
  return undefined;
};

export const setChordAnchor: Command<{ blockId: string; chordId: string; symbol: string; shapeId: string | null }> = (
  doc,
  args,
) => {
  const { chord } = findChord(doc, args.blockId, args.chordId);
  if (args.symbol.length === 0) refuse('invalidArguments');
  checkShape(doc, args.shapeId ?? undefined);
  chord.symbol = args.symbol;
  if (args.shapeId === null) delete chord.shapeId;
  else chord.shapeId = args.shapeId;
  return undefined;
};

export const removeChordAnchor: Command<{ blockId: string; chordId: string }> = (doc, args) => {
  const { line, chord } = findChord(doc, args.blockId, args.chordId);
  line.chords.splice(line.chords.indexOf(chord), 1);
  return undefined;
};

// ------------------------------------------------------------------ editing across lines, sections

/** A caret position in a lyrics block: a line and a UTF-16 index in its text. */
export interface LyricsPosition {
  lineId: string;
  at: number;
}

/** The lines of a block in reading order, with their section. */
export function lyricsLines(block: LyricsBlock): { sectionIndex: number; lineIndex: number; line: LyricLine }[] {
  return block.sections.flatMap((section, sectionIndex) =>
    section.lines.map((line, lineIndex) => ({ sectionIndex, lineIndex, line })),
  );
}

type LyricLine = LyricsBlock['sections'][number]['lines'][number];

const lyricsBlock = (doc: MusicDocument, blockId: string): LyricsBlock =>
  doc.blocks.find((b): b is LyricsBlock => b.id === blockId && b.type === 'lyrics') ?? refuse('notFound');

/** Splits pasted or typed text into lines: every kind of line break counts. */
export const textLines = (text: string): string[] => text.split(/\r\n|\r|\n|\u2028|\u2029/);

/**
 * Replaces the text from one position to another, possibly on different lines and sections, with a text
 * that may hold line breaks (typing, Delete, Backspace, Enter, cut, paste; LYR-1). The chords follow
 * data model § 4.6: those before the start stay, those after the end follow their characters, those of
 * the text removed go to the character after the new text. None is ever lost (LYR-3). Sections after
 * the start that the range reaches into join the section of the start.
 */
export const replaceLyricsRange: Command<{
  blockId: string;
  from: LyricsPosition;
  to: LyricsPosition;
  text: string;
}> = (doc, args, ctx) => {
  const block = lyricsBlock(doc, args.blockId);
  const flat = lyricsLines(block);
  const fromIndex = flat.findIndex((l) => l.line.id === args.from.lineId);
  const toIndex = flat.findIndex((l) => l.line.id === args.to.lineId);
  const first = flat[fromIndex];
  const last = flat[toIndex];
  if (!first || !last) return refuse('notFound');
  const { at: fromAt } = args.from;
  const { at: toAt } = args.to;
  const valid = (line: LyricLine, at: number): boolean => Number.isInteger(at) && at >= 0 && at <= line.text.length;
  if (!valid(first.line, fromAt) || !valid(last.line, toAt)) refuse('invalidArguments');
  if (toIndex < fromIndex || (toIndex === fromIndex && toAt < fromAt)) refuse('invalidArguments');
  if (!isAnchorBoundary(first.line.text, fromAt) || !isAnchorBoundary(last.line.text, toAt))
    refuse('notAnchorBoundary');

  const pieces = textLines(args.text);
  const prefix = first.line.text.slice(0, fromAt);
  const suffix = last.line.text.slice(toAt);
  const kept = first.line.chords.filter((c) => c.at < fromAt);
  // The chords of the removed text, in reading order, then those after the end.
  const removed = flat
    .slice(fromIndex, toIndex + 1)
    .flatMap(({ line }) =>
      line.chords.filter(
        (c) => (line.id !== first.line.id || c.at >= fromAt) && (line.id !== last.line.id || c.at < toAt),
      ),
    );
  const after = last.line.chords.filter((c) => c.at >= toAt);
  const lastPiece = pieces[pieces.length - 1] ?? '';
  const lastStart = pieces.length === 1 ? prefix.length + lastPiece.length : lastPiece.length;
  const moved = [
    ...removed.map((c) => ({ ...c, at: lastStart })),
    ...after.map((c) => ({ ...c, at: lastStart + c.at - toAt })),
  ];

  const texts =
    pieces.length === 1
      ? [prefix + lastPiece + suffix]
      : [prefix + (pieces[0] ?? ''), ...pieces.slice(1, -1), lastPiece + suffix];
  const newLines: LyricLine[] = texts.map((text, i) => ({
    id: i === 0 ? first.line.id : ctx.ids.next('l'),
    text,
    chords: [],
  }));
  const firstNew = newLines[0];
  const lastNew = newLines[newLines.length - 1];
  if (!firstNew || !lastNew) return refuse('invalidArguments');
  firstNew.chords = kept.map((c) => ({ ...c }));
  lastNew.chords = [...lastNew.chords, ...moved];
  for (const line of newLines) settle(line.text, line.chords);

  // The lines after the end in the section of the end come along, then the sections in between go.
  const startSection = block.sections[first.sectionIndex];
  const endSection = block.sections[last.sectionIndex];
  if (!startSection || !endSection) return refuse('notFound');
  const tail = endSection.lines.slice(last.lineIndex + 1);
  if (first.sectionIndex === last.sectionIndex) {
    startSection.lines.splice(first.lineIndex, last.lineIndex - first.lineIndex + 1, ...newLines);
  } else {
    startSection.lines.splice(first.lineIndex, startSection.lines.length - first.lineIndex, ...newLines, ...tail);
    block.sections.splice(first.sectionIndex + 1, last.sectionIndex - first.sectionIndex);
  }
  return undefined;
};

/** A new section starting at a line: that line and the ones after it move into it (LYR-7). */
export const splitLyricsSection: Command<{ blockId: string; lineId: string; label: string }> = (doc, args, ctx) => {
  const block = lyricsBlock(doc, args.blockId);
  for (const [s, section] of block.sections.entries()) {
    const index = section.lines.findIndex((l) => l.id === args.lineId);
    if (index < 0) continue;
    if (index === 0) refuse('sectionStartsHere');
    const lines = section.lines.splice(index);
    block.sections.splice(s + 1, 0, { id: ctx.ids.next('sec'), label: args.label, lines });
    return undefined;
  }
  return refuse('notFound');
};

export const setLyricsSectionLabel: Command<{ blockId: string; sectionId: string; label: string }> = (doc, args) => {
  const section = lyricsBlock(doc, args.blockId).sections.find((s) => s.id === args.sectionId) ?? refuse('notFound');
  section.label = args.label;
  return undefined;
};

/** Ends a section: its lines join the section before, its label goes (an explicit gesture). */
export const mergeLyricsSection: Command<{ blockId: string; sectionId: string }> = (doc, args) => {
  const block = lyricsBlock(doc, args.blockId);
  const index = block.sections.findIndex((s) => s.id === args.sectionId);
  const section = block.sections[index];
  const previous = block.sections[index - 1];
  if (!section) return refuse('notFound');
  if (!previous) return refuse('firstSection');
  previous.lines.push(...section.lines);
  block.sections.splice(index, 1);
  return undefined;
};

export const moveLyricsSection: Command<{ blockId: string; sectionId: string; index: number }> = (doc, args) => {
  const block = lyricsBlock(doc, args.blockId);
  const from = block.sections.findIndex((s) => s.id === args.sectionId);
  if (from < 0) return refuse('notFound');
  if (!Number.isInteger(args.index) || args.index < 0 || args.index >= block.sections.length)
    refuse('invalidArguments');
  const [section] = block.sections.splice(from, 1);
  if (section) block.sections.splice(args.index, 0, section);
  return undefined;
};

/** A new song (+ Block): one section with the given label and one empty line. */
export function newLyricsBlock(id: string, ids: () => string, label: string): LyricsBlock {
  return {
    id,
    type: 'lyrics',
    columns: 1,
    showDiagrams: false,
    sections: [{ id: ids(), label, lines: [{ id: ids(), text: '', chords: [] }] }],
  };
}

/**
 * Edit › Remove the chords of the selection: deleting text never removes a chord (LYR-3),
 * this does, on purpose. A selection that reaches the end of a line takes the chords past its end too.
 */
export const removeChordsInRange: Command<{ blockId: string; from: LyricsPosition; to: LyricsPosition }> = (
  doc,
  args,
) => {
  const block = lyricsBlock(doc, args.blockId);
  const flat = lyricsLines(block);
  const first = flat.findIndex((l) => l.line.id === args.from.lineId);
  const last = flat.findIndex((l) => l.line.id === args.to.lineId);
  if (first < 0 || last < 0) return refuse('notFound');
  if (last < first || (last === first && args.to.at < args.from.at)) refuse('invalidArguments');
  let removed = 0;
  flat.slice(first, last + 1).forEach(({ line }, i) => {
    const start = i === 0 ? args.from.at : 0;
    const end = first + i === last && args.to.at < line.text.length ? args.to.at : Infinity;
    const keep = line.chords.filter((c) => c.at < start || c.at >= end);
    removed += line.chords.length - keep.length;
    line.chords = keep;
  });
  if (removed === 0) refuse('noChordsSelected');
  return undefined;
};
