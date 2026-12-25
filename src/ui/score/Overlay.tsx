import { useMemo } from 'react';
import { noteAtCursor, type TabPosition } from '../../core/input/tab';
import { findScore, locateEvent } from '../../core/model/query';
import type { MusicDocument } from '../../core/model/schema';
import { onsetX } from '../../engraving/hit/hit-map';
import type { EngravedPage } from '../../engraving/types';
import { selectedEvents } from '../editor/actions';
import { useEditor } from '../editor/store';
import { useT } from '../i18n';
import { pitchName, useNoteNames } from '../note-names';
import type { Ghost } from './ghost';
import { DOT_GLYPH, HEAD_GLYPHS, MUSIC_FONT_FAMILY, REST_GLYPHS } from './glyphs';
import { usePointer } from './pointer';
import { PlaybackCursor } from '../playback/PlaybackCursor';

const ACCENT = '#1f5fbf';
const REFUSED = '#c62828';

/** Ledger lines a head needs above or below a five-line staff. */
function ledgerSteps(steps: number): number[] {
  const result: number[] = [];
  for (let s = -2; s >= steps; s -= 2) result.push(s);
  for (let s = 10; s <= steps; s += 2) result.push(s);
  return result;
}

function GhostMark({ ghost, confirmed }: { ghost: Ghost; confirmed: boolean }) {
  const t = useT();
  const names = useNoteNames();
  const color = ghost.valid ? ACCENT : REFUSED;
  const size = ghost.lineSpacing * 4;
  const { base } = ghost.duration;
  const glyph = ghost.rest ? REST_GLYPHS[base] : HEAD_GLYPHS[base];
  const width = ghost.lineSpacing * 1.2;
  const label = ghost.sound
    ? t(`drum.${ghost.sound}` as 'drum.snare')
    : ghost.shown
      ? pitchName(ghost.shown, names)
      : '';
  const labelSize = 3;
  return (
    <g data-testid={confirmed ? 'ghost-confirmed' : 'ghost'} data-valid={ghost.valid} opacity={confirmed ? 0.9 : 0.75}>
      {!ghost.rest &&
        ledgerSteps(ghost.steps).map((s) => (
          <line
            key={s}
            x1={ghost.x - width * 0.85}
            x2={ghost.x + width * 0.85}
            y1={ghost.topLineY + (s * ghost.lineSpacing) / 2}
            y2={ghost.topLineY + (s * ghost.lineSpacing) / 2}
            stroke={color}
            strokeWidth={0.18}
          />
        ))}
      <text
        x={ghost.x - width / 2}
        y={ghost.rest ? ghost.topLineY + 2 * ghost.lineSpacing : ghost.y}
        fontFamily={MUSIC_FONT_FAMILY}
        fontSize={size}
        fill={color}
      >
        {glyph}
        {ghost.duration.dots > 0 ? ` ${DOT_GLYPH.repeat(ghost.duration.dots)}` : ''}
      </text>
      {label && !confirmed && (
        <text
          data-testid="ghost-label"
          x={ghost.x + width}
          y={ghost.y - ghost.lineSpacing}
          fontSize={labelSize}
          fontFamily="system-ui, sans-serif"
          fill={color}
          stroke="#ffffff"
          strokeWidth={0.6}
          paintOrder="stroke"
        >
          {label}
        </text>
      )}
    </g>
  );
}

/** Where the tablature cursor sits on this page, if its measure is here. */
function cursorBox(doc: MusicDocument, cursor: TabPosition, page: EngravedPage) {
  const block = findScore(doc, cursor.blockId);
  const measureIndex = block?.measures.findIndex((m) => m.id === cursor.measureId) ?? -1;
  for (const { slice, x, y } of page.slices) {
    for (const hit of slice.hits) {
      if (hit.kind !== 'staff' || !hit.tab || hit.partId !== cursor.partId || hit.measureIndex !== measureIndex)
        continue;
      if (hit.blockId !== cursor.blockId) continue;
      return {
        x: x + onsetX(hit, cursor.onset),
        y: y + hit.topLineY + (cursor.string - 1) * hit.lineSpacing,
        size: hit.lineSpacing,
      };
    }
  }
  return undefined;
}

/**
 * The tablature cursor (interface § 2.4): a box on the string, with the fret already there, drawn at once
 * so that a typed number shows before the page is laid out again. Red when a fret was refused (TAB-3).
 */
function TabCursorMark({ page }: { page: EngravedPage }) {
  const doc = useEditor((s) => s.doc);
  const cursor = useEditor((s) => s.tabCursor);
  const refused = useEditor((s) => s.cursorRefused);
  if (!doc || !cursor) return null;
  const box = cursorBox(doc, cursor, page);
  if (!box) return null;
  const note = noteAtCursor(doc, cursor);
  const color = refused ? REFUSED : ACCENT;
  const w = box.size * 1.9;
  const h = box.size * 1.15;
  const text = note === undefined ? '' : note.dead ? 'X' : String(note.fret ?? '');
  return (
    <g
      data-testid="tab-cursor"
      data-string={cursor.string}
      data-onset={cursor.onset.join('/')}
      data-refused={refused}
      data-fret={text}
    >
      <rect
        x={box.x - w / 2}
        y={box.y - h / 2}
        width={w}
        height={h}
        rx={0.3}
        fill="#ffffff"
        stroke={color}
        strokeWidth={0.25}
      />
      {text && (
        <text
          x={box.x}
          y={box.y}
          fontSize={box.size * 1.05}
          fontFamily="system-ui, sans-serif"
          textAnchor="middle"
          dominantBaseline="central"
          fill={color}
        >
          {text}
        </text>
      )}
    </g>
  );
}

/**
 * A layer over a page with the ghost note, the selection and the area being dragged. It is never part of
 * the page SVG, so exports and prints do not see it (EXP-5).
 */
export function Overlay({ page }: { page: EngravedPage }) {
  const ghost = usePointer((s) => (s.ghost?.page === page.number ? s.ghost : null));
  const confirmed = usePointer((s) => (s.confirmed?.page === page.number ? s.confirmed : null));
  const area = usePointer((s) => (s.area?.page === page.number ? s.area : null));
  const doc = useEditor((s) => s.doc);
  const selection = useEditor((s) => s.selection);

  const focus = useEditor((s) => s.blockFocus);

  const marks = useMemo(() => {
    const boxes: { key: string; x: number; y: number; w: number; h: number }[] = [];
    // A chosen diagram or progression measure; a whole block chosen in the list marks all its items.
    if (focus) {
      for (const { slice, x, y } of page.slices) {
        for (const hit of slice.hits) {
          if (hit.kind !== 'item' || hit.blockId !== focus.blockId) continue;
          if (focus.itemId !== undefined && hit.itemId !== focus.itemId) continue;
          boxes.push({ key: hit.itemId, x: x + hit.bounds.x, y: y + hit.bounds.y, w: hit.bounds.w, h: hit.bounds.h });
        }
      }
      return boxes;
    }
    if (!doc || !selection) return [];
    if (selection.kind === 'events') {
      const ids = new Set(selectedEvents(doc, selection).map((e) => e.id));
      const single = selection.anchor === selection.focus ? selection.noteId : undefined;
      const noteIndex = single
        ? locateEvent(doc, selection.anchor)?.event.notes.findIndex((n) => n.id === single)
        : undefined;
      for (const { slice, x, y } of page.slices) {
        for (const hit of slice.hits) {
          if (hit.kind !== 'head' || !ids.has(hit.eventId)) continue;
          if (noteIndex !== undefined && noteIndex >= 0 && hit.noteIndex !== undefined && hit.noteIndex !== noteIndex)
            continue;
          const pad = 0.4;
          boxes.push({
            key: `${hit.eventId}-${String(hit.noteIndex)}-${String(hit.onTab)}`,
            x: x + hit.bounds.x - pad,
            y: y + hit.bounds.y - pad,
            w: hit.bounds.w + 2 * pad,
            h: hit.bounds.h + 2 * pad,
          });
        }
      }
    } else {
      const parts = new Set(selection.partIds);
      for (const { slice, x, y } of page.slices) {
        for (const hit of slice.hits) {
          if (hit.kind !== 'staff' || hit.blockId !== selection.blockId || !parts.has(hit.partId)) continue;
          if (hit.measureIndex < selection.from || hit.measureIndex > selection.to) continue;
          const pad = hit.lineSpacing;
          boxes.push({
            key: `${hit.rowId}-${String(hit.measureIndex)}-${String(hit.tab)}`,
            x: x + hit.bounds.x,
            y: y + hit.bounds.y - pad,
            w: hit.bounds.w,
            h: hit.bounds.h + 2 * pad,
          });
        }
      }
    }
    return boxes;
  }, [doc, selection, page, focus]);

  return (
    <svg
      className="page-overlay"
      viewBox={`0 0 ${String(page.widthMm)} ${String(page.heightMm)}`}
      aria-hidden="true"
      data-testid="overlay"
    >
      {marks.map((m) => (
        <rect
          key={m.key}
          data-testid="selection-mark"
          x={m.x}
          y={m.y}
          width={m.w}
          height={m.h}
          rx={0.4}
          fill={ACCENT}
          fillOpacity={0.18}
          stroke={ACCENT}
          strokeWidth={0.2}
        />
      ))}
      {area && (
        <rect
          x={Math.min(area.x0, area.x1)}
          y={Math.min(area.y0, area.y1)}
          width={Math.abs(area.x1 - area.x0)}
          height={Math.abs(area.y1 - area.y0)}
          fill={ACCENT}
          fillOpacity={0.08}
          stroke={ACCENT}
          strokeWidth={0.2}
          strokeDasharray="1 0.6"
        />
      )}
      <TabCursorMark page={page} />
      <PlaybackCursor page={page} />
      {confirmed && <GhostMark ghost={confirmed} confirmed />}
      {ghost && <GhostMark ghost={ghost} confirmed={false} />}
    </svg>
  );
}
