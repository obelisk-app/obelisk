'use client';

import { useEffect, useMemo, useRef, type MouseEvent } from 'react';
import { CANVAS_WIDTH, CANVAS_HEIGHT, type GameState, type HexCoord } from 'vesta';
import { drawVestaBoard } from '@/utils/games/vesta/draw-board';
import { hexPolygon } from '@/lib/games/vesta/geometry';
import { resolveBoardPick, validPositionKeys, type EdgePick, type VertexPick } from '@/utils/games/vesta/board-pick';
import type { PickMode } from '@/types/games/vesta/pick-mode';
import { boardPointFromClick } from '@/utils/games/vesta/board-click';

export interface VestaBoardInput {
  state: GameState;
  mode: PickMode;
  onPickVertex?: (spot: VertexPick) => void;
  onPickEdge?: (edge: EdgePick) => void;
  onPickHex?: (hex: HexCoord) => void;
}

/**
 * The board canvas: repaints on every state or mode change, highlighting the
 * engine's own legal spots for the mode, and turns a click into the vertex,
 * edge or hex it landed on, if that is one the rules allow.
 */
export function useVestaBoard({ state, mode, onPickVertex, onPickEdge, onPickHex }: VestaBoardInput) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const valid = useMemo(() => validPositionKeys(state, mode), [state, mode]);
  // Remove the engine's unused ocean margins. Keep the original canvas and
  // its coordinate system so taps still work while zoomed and scrolled.
  const frame = useMemo(() => {
    const vertices = state.board.tiles.flatMap(tile => hexPolygon(tile.coord));
    const xs = vertices.map(p => p.x), ys = vertices.map(p => p.y);
    const x = Math.floor(Math.min(...xs)) - 18, y = Math.floor(Math.min(...ys)) - 18;
    const width = Math.ceil(Math.max(...xs)) + 18 - x, height = Math.ceil(Math.max(...ys)) + 18 - y;
    return {
      ratio: width / height,
      style: { width: `${100 * CANVAS_WIDTH / width}%`, height: `${100 * CANVAS_HEIGHT / height}%`,
        left: `${-100 * x / width}%`, top: `${-100 * y / height}%` },
    };
  }, [state.board.tiles]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    drawVestaBoard(ctx, state, mode, valid);
    if (!valid.size || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const start = performance.now();
    let last = start;
    let id = requestAnimationFrame(function pulse(now) {
      const progress = Math.min(1, Math.max(0, (now - start) / 540));
      if (progress === 1 || now - last >= 33) {
        drawVestaBoard(ctx, state, mode, valid, Math.sin(Math.PI * progress));
        last = now;
      }
      if (progress < 1) id = requestAnimationFrame(pulse);
    });
    return () => cancelAnimationFrame(id);
  }, [state, mode, valid]);

  const onClick = (e: MouseEvent<HTMLCanvasElement>) => {
    if (mode === 'none') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const { x, y } = boardPointFromClick(e.clientX, e.clientY, canvas.getBoundingClientRect(), {
      width: CANVAS_WIDTH,
      height: CANVAS_HEIGHT,
    });
    const pick = resolveBoardPick(mode, x, y, valid);
    if (!pick) return;
    if (pick.kind === 'hex') onPickHex?.(pick.hex);
    else if (pick.kind === 'edge') onPickEdge?.(pick.edge);
    else onPickVertex?.(pick.spot);
  };

  return { canvasRef, onClick, pickable: mode !== 'none', frame };
}
