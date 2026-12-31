import { describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useCascadeReveal } from '@/hooks/games/chain-reaction/useCascadeReveal';
import type { CellSnapshot } from '@/utils/games/chain-reaction/cascade';

const grid = (): CellSnapshot[] => Array.from({ length: 4 }, () => ({ count: 0, owner: null }));

describe('useCascadeReveal', () => {
  it.each([true, false])('respects reduced motion (%s) without changing the final cells', reduce => {
    vi.useFakeTimers();
    vi.stubGlobal('matchMedia', () => ({ matches: reduce }));
    try {
      const props = { cells: grid(), seats: { a: 0, b: 1 }, currentTurn: 'a', rows: 2, cols: 2, mySeats: ['a'] };
      props.cells[0] = { count: 1, owner: 0 };
      props.cells[3] = { count: 1, owner: 1 };
      const { result, rerender, unmount } = renderHook((p: typeof props) => useCascadeReveal(p), { initialProps: props });
      const cells = [grid()[0], props.cells[0], props.cells[0], props.cells[3]];
      result.current.noteOwnClick(0);
      rerender({ ...props, cells, currentTurn: 'b' });
      expect(result.current.animating).toBe(!reduce);
      expect(!!result.current.explosions[0]).toBe(!reduce);
      expect(result.current.displayCells).toEqual(cells);
      unmount();
    } finally { vi.useRealTimers(); vi.unstubAllGlobals(); }
  });
  it('never paints the first move in place of a fast reply or a batch of turns', () => {
    const props = { cells: grid(), seats: { a: 0, b: 1 }, currentTurn: 'a', rows: 2, cols: 2, mySeats: ['a'] };
    const { result, rerender } = renderHook((p: typeof props) => useCascadeReveal(p), { initialProps: props });
    const first = grid();
    first[0] = { count: 1, owner: 0 };
    result.current.noteOwnClick(0);
    rerender({ ...props, cells: first, currentTurn: 'b' });
    const second = first.slice();
    second[3] = { count: 1, owner: 1 };
    rerender({ ...props, cells: second });
    expect(result.current.displayCells).toEqual(second);
    const batch = second.slice();
    batch[1] = first[0];
    batch[2] = second[3];
    rerender({ ...props, cells: batch });
    expect(result.current.displayCells).toEqual(batch);
    expect(result.current.animating).toBe(false);
    rerender({ ...props, cells: first });
    expect(result.current.displayCells).toEqual(first);
  });

  it('keeps its state when handed a rebuilt board with the same cells and no seated mover', () => {
    const props = { cells: grid(), seats: {}, currentTurn: 'a', rows: 2, cols: 2, mySeats: ['a'] };
    const { result, rerender } = renderHook((p: typeof props) => useCascadeReveal(p), { initialProps: props });
    const first = result.current.displayCells;
    rerender({ ...props, cells: grid() });
    rerender({ ...props, cells: grid() });
    expect(result.current.displayCells).toBe(first);
    expect(result.current.animating).toBe(false);
  });

  it('still shows a board whose cells did change', () => {
    const props = { cells: grid(), seats: {}, currentTurn: 'a', rows: 2, cols: 2, mySeats: ['a'] };
    const { result, rerender } = renderHook((p: typeof props) => useCascadeReveal(p), { initialProps: props });
    const next = grid();
    next[0] = { count: 1, owner: 0 };
    rerender({ ...props, cells: next });
    expect(result.current.displayCells).toBe(next);
  });
});
