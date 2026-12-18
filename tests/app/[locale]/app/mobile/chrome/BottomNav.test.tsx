import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { LocaleProvider } from '@tests/support/intl';
import { BottomNav } from '@/app/[locale]/app/mobile/chrome/BottomNav';
import type { NavState } from '@/utils/shell/mobile/url-state';
import { initialNav } from '@/constants/shell/mobile';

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
});
