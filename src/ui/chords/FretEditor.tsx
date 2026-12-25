import { useId, useRef, useState } from 'react';
import type { FrettedShape } from '../../core/chords/library';
import { useT } from '../i18n';

type Draft = Omit<FrettedShape, 'id'>;
type Fret = Draft['frets'][number];

/** Screen pixels between two strings and between two frets of the large grid. */
const STRING_PX = 30;
const FRET_PX = 38;
const TOP_PX = 30;
const LEFT_PX = 34;

/** A click on a fret: puts the dot there, or takes it away (the string is then not played). */
export function toggleDot(draft: Draft, string: number, fret: number): Draft {
  const frets = [...draft.frets];
  const inBarre = draft.barres.find((b) => b.fret === fret && string >= b.firstString && string <= b.lastString);
  if (inBarre) return { ...draft, barres: draft.barres.filter((b) => b !== inBarre) };
  frets[string - 1] = frets[string - 1] === fret ? 'x' : fret;
  return { ...draft, frets };
}

/** A click above a string: open, then not played. */
export function toggleOpen(draft: Draft, string: number): Draft {
  const frets = [...draft.frets];
  frets[string - 1] = frets[string - 1] === 0 ? 'x' : 0;
  return {
    ...draft,
    frets,
    barres: draft.barres.filter((b) => string < b.firstString || string > b.lastString),
  };
}

/** A drag across strings on one fret: a barre there; the strings under it that were lower take that fret. */
export function addBarre(draft: Draft, fret: number, a: number, b: number): Draft {
  const firstString = Math.min(a, b);
  const lastString = Math.max(a, b);
  const frets: Fret[] = draft.frets.map((f, i) => {
    const string = i + 1;
    if (string < firstString || string > lastString) return f;
    return f === 'x' || f < fret ? fret : f;
  });
  const barres = [
    ...draft.barres.filter((x) => x.fret !== fret || x.lastString < firstString || x.firstString > lastString),
    { fret, firstString, lastString },
  ];
  return { ...draft, frets, barres };
}

/** Where the keyboard cursor of the grid is: a string, and a fret or 0 for the row above the nut. */
interface Cursor {
  string: number;
  row: number;
}

/**
 * The keyboard on the grid (GEN-5): arrows move, Space or Enter put or take a dot (above the
 * nut: open or not played), B on two strings of one fret makes a barre. Returns the new cursor, the new
 * draft and the barre start, or undefined for a key the grid does not use.
 */
export function gridKey(
  draft: Draft,
  cursor: Cursor,
  barreStart: Cursor | null,
  key: string,
): { cursor: Cursor; draft: Draft; barreStart: Cursor | null } | undefined {
  const strings = draft.frets.length;
  const lastFret = draft.firstFret + draft.visibleFrets - 1;
  const move = (next: Cursor) => ({ cursor: next, draft, barreStart });
  switch (key) {
    case 'ArrowLeft':
      return move({ ...cursor, string: Math.min(strings, cursor.string + 1) });
    case 'ArrowRight':
      return move({ ...cursor, string: Math.max(1, cursor.string - 1) });
    case 'ArrowUp':
      return move({ ...cursor, row: cursor.row <= draft.firstFret ? 0 : cursor.row - 1 });
    case 'ArrowDown':
      return move({ ...cursor, row: cursor.row === 0 ? draft.firstFret : Math.min(lastFret, cursor.row + 1) });
    case ' ':
    case 'Enter':
      return {
        cursor,
        draft: cursor.row === 0 ? toggleOpen(draft, cursor.string) : toggleDot(draft, cursor.string, cursor.row),
        barreStart: null,
      };
    case 'b':
    case 'B':
      if (cursor.row === 0) return move(cursor);
      if (barreStart && barreStart.row === cursor.row && barreStart.string !== cursor.string)
        return { cursor, draft: addBarre(draft, cursor.row, barreStart.string, cursor.string), barreStart: null };
      return { cursor, draft, barreStart: cursor };
    default:
      return undefined;
  }
}

/**
 * The large editable grid of interface § 2.5 (CHD-2), always vertical: the lowest string on the left.
 * Click on a fret = dot, click above a string = ○ / ×, horizontal drag = barre; the same from the keyboard.
 */
export function FretEditor({ draft, onChange }: { draft: Draft; onChange: (draft: Draft) => void }) {
  const t = useT();
  const gridId = useId();
  const strings = draft.frets.length;
  const drag = useRef<{ string: number; fret: number } | null>(null);
  const width = LEFT_PX * 2 + (strings - 1) * STRING_PX;
  const height = TOP_PX + draft.visibleFrets * FRET_PX + 10;
  const x = (string: number): number => LEFT_PX + (strings - string) * STRING_PX;
  const y = (fret: number): number => TOP_PX + (fret - draft.firstFret + 0.5) * FRET_PX;
  const frets = Array.from({ length: draft.visibleFrets }, (_, i) => draft.firstFret + i);
  const stringList = Array.from({ length: strings }, (_, i) => strings - i);
  const [cursor, setCursor] = useState<Cursor>({ string: strings, row: draft.firstFret });
  const [barreStart, setBarreStart] = useState<Cursor | null>(null);
  const [focused, setFocused] = useState(false);
  // The grid can scroll to other frets: the cursor stays on the frets shown.
  const row =
    cursor.row === 0 ? 0 : Math.min(draft.firstFret + draft.visibleFrets - 1, Math.max(draft.firstFret, cursor.row));
  const at = { string: Math.min(strings, cursor.string), row };
  const fretOf = draft.frets[at.string - 1];
  const where =
    at.row === 0 ? t('chord.openOrMuted', { string: at.string }) : t('chord.cell', { string: at.string, fret: at.row });
  const state =
    at.row === 0
      ? t(fretOf === 0 ? 'chord.stateOpen' : fretOf === 'x' ? 'chord.stateMuted' : 'chord.stateFretted')
      : t(fretOf === at.row ? 'chord.stateDot' : 'chord.stateEmpty');

  const release = (string: number, fret: number): void => {
    const start = drag.current;
    drag.current = null;
    if (!start) return;
    if (start.fret === fret && start.string !== string) onChange(addBarre(draft, fret, start.string, string));
    else if (start.string === string && start.fret === fret) onChange(toggleDot(draft, string, fret));
  };

  return (
    <>
      <svg
        className="fret-editor"
        width={width}
        height={height}
        role="application"
        aria-label={t('chord.grid')}
        aria-describedby={`${gridId}-where`}
        tabIndex={0}
        data-testid="chord-grid"
        onPointerLeave={() => {
          drag.current = null;
        }}
        onFocus={() => {
          setFocused(true);
        }}
        onBlur={() => {
          setFocused(false);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && barreStart) {
            setBarreStart(null);
            event.preventDefault();
            event.stopPropagation();
            return;
          }
          if (event.ctrlKey || event.metaKey || event.altKey) return;
          const result = gridKey(draft, at, barreStart, event.key);
          if (!result) return;
          event.preventDefault();
          event.stopPropagation();
          setCursor(result.cursor);
          setBarreStart(result.barreStart);
          if (result.draft !== draft) onChange(result.draft);
        }}
      >
        {draft.firstFret === 1 ? (
          <rect x={x(strings) - 1} y={TOP_PX - 5} width={(strings - 1) * STRING_PX + 2} height={5} className="nut" />
        ) : (
          <text x={x(strings) - 12} y={y(draft.firstFret) + 5} textAnchor="end" className="fret-number">
            {draft.firstFret}
          </text>
        )}
        {stringList.map((s) => (
          <line key={`s${String(s)}`} x1={x(s)} y1={TOP_PX} x2={x(s)} y2={TOP_PX + draft.visibleFrets * FRET_PX} />
        ))}
        {Array.from({ length: draft.visibleFrets + 1 }, (_, i) => (
          <line key={`f${String(i)}`} x1={x(strings)} y1={TOP_PX + i * FRET_PX} x2={x(1)} y2={TOP_PX + i * FRET_PX} />
        ))}
        {draft.barres.map((b) => (
          <rect
            key={`b${String(b.fret)}-${String(b.firstString)}`}
            className="dot"
            x={x(b.lastString) - 9}
            y={y(b.fret) - 9}
            width={x(b.firstString) - x(b.lastString) + 18}
            height={18}
            rx={9}
          />
        ))}
        {stringList.map((s) => {
          const f = draft.frets[s - 1];
          return (
            <g key={`m${String(s)}`}>
              <rect
                className="hit"
                x={x(s) - STRING_PX / 2}
                y={0}
                width={STRING_PX}
                height={TOP_PX - 6}
                data-testid={`chord-marker-${String(s)}`}
                aria-hidden="true"
                onClick={() => {
                  onChange(toggleOpen(draft, s));
                }}
              />
              {f === 0 && <circle className="open" cx={x(s)} cy={TOP_PX / 2 - 2} r={7} pointerEvents="none" />}
              {f === 'x' && (
                <g className="muted-mark" pointerEvents="none">
                  <line x1={x(s) - 6} y1={TOP_PX / 2 - 8} x2={x(s) + 6} y2={TOP_PX / 2 + 4} />
                  <line x1={x(s) - 6} y1={TOP_PX / 2 + 4} x2={x(s) + 6} y2={TOP_PX / 2 - 8} />
                </g>
              )}
              {typeof f === 'number' &&
                f > 0 &&
                !draft.barres.some((b) => b.fret === f && s >= b.firstString && s <= b.lastString) && (
                  <circle className="dot" cx={x(s)} cy={y(f)} r={9} pointerEvents="none" />
                )}
              {frets.map((fret) => (
                <rect
                  key={fret}
                  className="hit"
                  x={x(s) - STRING_PX / 2}
                  y={TOP_PX + (fret - draft.firstFret) * FRET_PX}
                  width={STRING_PX}
                  height={FRET_PX}
                  data-testid={`chord-cell-${String(s)}-${String(fret)}`}
                  aria-hidden="true"
                  onPointerDown={(event) => {
                    event.currentTarget.releasePointerCapture(event.pointerId);
                    drag.current = { string: s, fret };
                  }}
                  onPointerUp={() => {
                    release(s, fret);
                  }}
                />
              ))}
            </g>
          );
        })}
        {focused && (
          <rect
            className="grid-cursor"
            data-testid="chord-grid-cursor"
            x={x(at.string) - STRING_PX / 2 + 1}
            y={at.row === 0 ? 1 : TOP_PX + (at.row - draft.firstFret) * FRET_PX + 1}
            width={STRING_PX - 2}
            height={(at.row === 0 ? TOP_PX - 6 : FRET_PX) - 2}
            rx={3}
            pointerEvents="none"
          />
        )}
        {barreStart && barreStart.row >= draft.firstFret && barreStart.row < draft.firstFret + draft.visibleFrets && (
          <rect
            className="grid-barre-start"
            x={x(barreStart.string) - 11}
            y={y(barreStart.row) - 11}
            width={22}
            height={22}
            rx={11}
            pointerEvents="none"
          />
        )}
      </svg>
      <p id={`${gridId}-where`} className="visually-hidden" aria-live="polite" data-testid="chord-grid-where">
        {`${where}: ${state}${barreStart ? `. ${t('chord.barreStarted')}` : ''}`}
      </p>
    </>
  );
}
