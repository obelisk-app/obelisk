import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { fakeBridge } from '@tests/support/fake-bridge';
import { renderWithBridge } from '@tests/support/render-with-bridge';
import { LocaleProvider } from '@tests/support/intl';
import { BottomNav } from '@/app/[locale]/app/mobile/chrome/BottomNav';
import type { NavState } from '@/utils/shell/mobile/url-state';
import { initialNav } from '@/constants/shell/mobile';

vi.mock('@/hooks/relay/rail/useRelayDeckCard', () => ({ useRelayDeckCard: () => ({ loaded: true, name: 'Test', unread: 0 }) }));

const nav = (over: Partial<NavState>): NavState => ({ ...initialNav, ...over });
const renderNav = (props: Partial<React.ComponentProps<typeof BottomNav>> = {}) => render(
  <LocaleProvider initialLocale="en">
    <BottomNav nav={nav({})} onTabPress={vi.fn()} {...props} />
  </LocaleProvider>,
);

describe('BottomNav', () => {
  it('puts conversations first and keeps the Inbox out of primary navigation', () => {
    renderNav();
    const tabs = screen.getAllByRole('button');
    expect(tabs.map((b) => b.getAttribute('aria-label'))).toEqual(['Servers', 'DMs', 'Feed', 'You']);
    expect(tabs.map((b) => b.getAttribute('data-tour'))).toEqual([null, 'dm-list', 'nav-feed', 'profile-button']);
  });

  it('marks the tab of a top-level screen active', () => {
    renderNav({ nav: nav({ screen: 'feed' }) });
    expect(screen.getByLabelText('Feed')).toHaveAttribute('aria-current', 'page');
    expect(screen.getByLabelText('Servers').className).not.toContain('active');
  });

  it('marks the parent tab active on a sub-screen, preferring where the person came from', () => {
    renderNav({ nav: nav({ screen: 'profile-view', parentScreen: 'inbox' }) });
    expect(screen.getByLabelText('Servers')).toHaveAttribute('aria-current', 'page');
  });

  it('shows the badges, capped at 99+, and none for zero', () => {
    renderNav({ dmBadge: 4, serverBadge: 150 });
    expect(screen.getByLabelText('DMs').querySelector('.nav-badge')?.textContent).toBe('4');
    expect(screen.getByLabelText('Servers').querySelector('.nav-badge')?.textContent).toBe('99+');
    expect(screen.getByLabelText('Servers')).toHaveAccessibleDescription('150 unread messages');
    renderNav({ dmBadge: 0 });
    expect(screen.getAllByLabelText('DMs')[1].querySelector('.nav-badge')).toBeNull();
  });

  it('reports the pressed tab', () => {
    const onTabPress = vi.fn();
    renderNav({ onTabPress });
    fireEvent.click(screen.getByLabelText('You'));
    expect(onTabPress).toHaveBeenCalledWith('settings-profile');
  });

  it('opens the relay deck from another tab on hold, consumes release and leaves a short tap alone', () => {
    vi.useFakeTimers();
    vi.stubGlobal('PointerEvent', MouseEvent);
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
    try {
      const onTabPress = vi.fn();
      const switchRelay = vi.fn();
      renderWithBridge(<BottomNav nav={nav({ screen: 'feed' })} onTabPress={onTabPress} />,
        fakeBridge({ configuredRelays: ['wss://one.test'], currentRelayUrl: 'wss://one.test' }, { switchRelay }));
      const servers = screen.getByLabelText('Servers');
      fireEvent.pointerDown(servers, { button: 0, pointerId: 1 });
      act(() => vi.advanceTimersByTime(500));
      fireEvent.pointerUp(servers);
      expect(fireEvent.touchEnd(servers, { cancelable: true })).toBe(false);
      fireEvent.click(servers);
      expect(screen.getByTestId('relay-deck')).toBeInTheDocument();
      expect(onTabPress).not.toHaveBeenCalled();
      fireEvent.keyDown(window, { key: 'Escape' });
      expect(switchRelay).not.toHaveBeenCalled();
      fireEvent.pointerDown(servers, { button: 0 });
      fireEvent.pointerCancel(servers);
      act(() => vi.advanceTimersByTime(600));
      expect(screen.queryByTestId('relay-deck')).toBeNull();
      fireEvent.pointerDown(servers, { button: 0 });
      fireEvent.pointerUp(servers);
      expect(fireEvent.touchEnd(servers, { cancelable: true })).toBe(true);
      fireEvent.click(servers);
      expect(onTabPress).toHaveBeenCalledExactlyOnceWith('server');
    } finally { vi.useRealTimers(); vi.unstubAllGlobals(); }
  });
});
