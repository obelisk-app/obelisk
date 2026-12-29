import { act, renderHook } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useMobileNavState } from '@/hooks/shell/mobile/nav/useMobileNavState';

afterEach(() => { vi.restoreAllMocks(); });

describe('useMobileNavState', () => {
  it('adds a single search entry so one Back closes it even if React replays state updates', () => {
    const push = vi.spyOn(window.history, 'pushState');
    const { result } = renderHook(() => useMobileNavState(null), { wrapper: StrictMode });
    act(() => result.current.pushNav(n => ({ ...n, screen: 'search', parentScreen: n.screen })));
    expect(result.current.nav.parentScreen).toBe('server');
    expect(push).toHaveBeenCalledTimes(1);
  });

  it('pushNav moves nav, mirrors it into navRef and pushes one history entry with the relay', () => {
    const push = vi.spyOn(window.history, 'pushState');
    const { result } = renderHook(() => useMobileNavState('wss://relay.example'));
    act(() => result.current.pushNav((n) => ({ ...n, screen: 'channel', groupId: 'g1' })));
    expect(result.current.nav.screen).toBe('channel');
    expect(result.current.navRef.current.groupId).toBe('g1');
    expect(push).toHaveBeenCalledTimes(1);
    expect(push.mock.calls[0][2]).toBe('/app?c=g1&relay=relay.example&s=channel');
  });

  it('uses the last destination when two actions run before React renders', () => {
    const { result } = renderHook(() => useMobileNavState(null));
    act(() => {
      result.current.pushNav(n => ({ ...n, screen: 'dms-list' }));
      result.current.pushNav(n => ({ ...n, screen: 'compose-dm', parentScreen: n.screen }));
    });
    expect(result.current.nav).toMatchObject({ screen: 'compose-dm', parentScreen: 'dms-list' });
    expect(window.history.state.nav).toEqual(result.current.nav);
  });

  it('records the slide direction, forward unless told otherwise', () => {
    const { result } = renderHook(() => useMobileNavState(null));
    act(() => result.current.pushNav((n) => ({ ...n, screen: 'feed' })));
    expect(result.current.slideDir).toBe('forward');
    act(() => result.current.pushNav((n) => ({ ...n, screen: 'server' }), 'back'));
    expect(result.current.slideDir).toBe('back');
  });
});
