import { useEffect, type PointerEvent, type MouseEvent } from 'react';
import type { BindableAction } from '@/lib/games/stacker/keymap';
import type { StackerRunner } from '@/lib/games/stacker/runner';

/** Use the runner's repeat clock. A drag off a key must release it too. */
export function useStackerPad(runner: StackerRunner) {
  useEffect(() => {
    const clear = () => {
      for (const kind of ['left', 'right', 'soft', 'hard', 'cw', 'ccw', 'flip', 'hold'] as const) runner.release(kind);
    };
    window.addEventListener('blur', clear);
    return () => { window.removeEventListener('blur', clear); clear(); };
  }, [runner]);
  return (kind: BindableAction) => ({
    onPointerDown: (ev: PointerEvent<HTMLButtonElement>) => {
      if (ev.button !== 0) return;
      ev.currentTarget.setPointerCapture?.(ev.pointerId);
      runner.press(kind);
    },
    onPointerUp: () => runner.release(kind),
    onPointerCancel: () => runner.release(kind),
    onLostPointerCapture: () => runner.release(kind),
    onContextMenu: (ev: MouseEvent) => ev.preventDefault(),
    onClick: (ev: MouseEvent) => {
      if (!ev.detail) { runner.press(kind); runner.release(kind); }
    },
  });
}
