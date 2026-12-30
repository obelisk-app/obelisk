import { act, renderHook } from '@testing-library/react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { PointerEvent } from 'react';
import { usePoolTable } from '@/hooks/games/pool/usePoolTable';
import { loadGameDef } from '@/lib/games/core/registry';
import { newPractice } from '@/lib/games/session/practice';
import { LocaleProvider } from '@tests/support/intl';

beforeAll(() => loadGameDef('pool').then(() => undefined));

function setup(foul = false) {
  const { session } = newPractice('pool', {}, ['A', 'B']);
  if (foul) Object.assign(session.state as object, { foul: 'miss' });
  const onAction = vi.fn().mockResolvedValue(undefined);
  const props = { session, mySeats: session.participants, seatLabel: String, busy: false, onAction };
  const hook = renderHook(p => usePoolTable(p), { wrapper: LocaleProvider, initialProps: props });
  const node = document.createElement('canvas');
  node.getBoundingClientRect = () => new DOMRect(0, 0, 1080, 580);
  const event = (type: string, x: number, y: number, id = 1) => ({
    type, currentTarget: node, clientX: x + 40, clientY: y + 40, pointerId: id, button: 0, buttons: 1, isPrimary: true,
  }) as PointerEvent<HTMLCanvasElement>;
  const pick = (type: string, x: number, y: number, id?: number) => act(() => hook.result.current.pick(event(type, x, y, id)));
  return { ...hook, props, pick, event, onAction };
}

describe('pool pointer ownership', () => {
  it('holds one cue until release and sends one shot only on explicit confirmation', () => {
    const { result, pick, event, onAction, props } = setup();
    pick('pointerdown', 100, 250);
    expect(result.current.held).toBe(true);
    pick('pointermove', 250, 100, 2);
    expect(result.current.angle).toBe(0);
    pick('pointermove', 250, 150);
    act(() => result.current.release(event('pointerup', 250, 150)));
    pick('pointermove', 900, 250);
    expect(result.current.held).toBe(false);
    expect(onAction).not.toHaveBeenCalled();
    act(() => result.current.shoot());
    expect(onAction).toHaveBeenCalledExactlyOnceWith({ dx: 0, dy: 10000, power: 80 }, props.session.currentTurn);
  });
  it('cancels a grip when play is interrupted and ignores spectators', () => {
    const { result, pick, event, onAction, props, rerender } = setup();
    pick('pointerdown', 100, 250);
    act(() => result.current.release(event('pointercancel', 100, 250)));
    pick('pointermove', 250, 100);
    expect(result.current.angle).toBe(0);
    pick('pointerdown', 100, 250);
    rerender({ ...props, busy: true });
    expect(result.current.held).toBe(false);
    rerender({ ...props, mySeats: [] });
    pick('pointerdown', 250, 100);
    act(() => result.current.shoot());
    expect(onAction).not.toHaveBeenCalled();
  });
  it('places the cue ball on a foul without starting a drag', () => {
    const { result, pick, onAction } = setup(true);
    act(() => result.current.toggle());
    pick('pointerdown', 694, 250);
    expect(result.current.placing).toBe(true);
    pick('pointerdown', 100.15, 110.05);
    pick('pointermove', 400, 90);
    act(() => result.current.shoot());
    expect(onAction.mock.calls[0][0]).toEqual({ dx: 10000, dy: 0, power: 100, cue: { x: 100, y: 110 } });
  });
});
