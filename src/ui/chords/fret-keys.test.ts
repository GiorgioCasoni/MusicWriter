import { describe, expect, it } from 'vitest';
import { gridKey } from './FretEditor';

const empty = {
  frets: ['x', 'x', 'x', 'x', 'x', 'x'],
  barres: [],
  firstFret: 1,
  visibleFrets: 5,
} as unknown as Parameters<typeof gridKey>[0];

/** Presses keys one after the other, from the lowest string on fret 1. */
function press(...keys: string[]) {
  let state = {
    draft: empty,
    cursor: { string: 6, row: 1 },
    barreStart: null as { string: number; row: number } | null,
  };
  for (const key of keys) state = gridKey(state.draft, state.cursor, state.barreStart, key) ?? state;
  return state;
}

describe('GEN-5: the chord grid from the keyboard', () => {
  it('arrows move between strings and frets, and up to the row above the nut', () => {
    expect(press('ArrowRight', 'ArrowRight', 'ArrowDown').cursor).toEqual({ string: 4, row: 2 });
    expect(press('ArrowUp').cursor).toEqual({ string: 6, row: 0 });
    expect(press('ArrowLeft', 'ArrowUp', 'ArrowUp', 'ArrowDown').cursor).toEqual({ string: 6, row: 1 });
    expect(press(...Array<string>(9).fill('ArrowDown')).cursor.row).toBe(5);
  });

  it('Space puts and takes a dot; above the nut it switches open and not played', () => {
    expect(press('ArrowDown', 'ArrowDown', ' ').draft.frets[5]).toBe(3);
    expect(press(' ', ' ').draft.frets[5]).toBe('x');
    expect(press('ArrowUp', 'Enter').draft.frets[5]).toBe(0);
    expect(press('ArrowUp', 'Enter', 'Enter').draft.frets[5]).toBe('x');
  });

  it('B on two strings of one fret makes a barre; a key the grid does not use is left alone', () => {
    const state = press('b', 'ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowRight', 'B');
    expect(state.draft.barres).toEqual([{ fret: 1, firstString: 1, lastString: 6 }]);
    expect(state.barreStart).toBeNull();
    expect(press('b').barreStart).toEqual({ string: 6, row: 1 });
    expect(gridKey(empty, { string: 6, row: 1 }, null, 'q')).toBeUndefined();
  });
});
