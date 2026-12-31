import { act, renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { useOnDemandView } from '@/hooks/common/useOnDemandView';

it('ignores dismissed imports, then shows the reopened view as soon as it resolves', async () => {
  const pending: ((value: string) => void)[] = [];
  const load = vi.fn(() => new Promise<string>(resolve => pending.push(resolve)));
  const { result, rerender } = renderHook((open: boolean) => useOnDemandView(() => load(), open), { initialProps: false });
  expect(load).not.toHaveBeenCalled();
  rerender(true);
  rerender(true);
  expect(load).toHaveBeenCalledOnce();
  rerender(false);
  rerender(true);
  await act(async () => pending[0]('dismissed'));
  expect(result.current).toBeNull();
  await act(async () => pending[1]('reopened'));
  expect(result.current).toBe('reopened');
  expect(load).toHaveBeenCalledTimes(2);
});
