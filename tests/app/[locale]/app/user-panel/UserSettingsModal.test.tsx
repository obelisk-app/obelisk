/**
 * The fullscreen settings: the neutral close (not a red "destructive"
 * circle), and one avatar fallback shared with the profile editor below it.
 */
import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { fakeBridge } from '@tests/support/fake-bridge';
import { renderWithBridge } from '@tests/support/render-with-bridge';
import { displayNameFor, avatarInitials } from '@/utils/identity/display-name';

vi.mock('@/services/media/blossom', () => ({ uploadToBlossom: vi.fn(), BlossomUploadError: class extends Error {} }));

import { UserSettingsModal } from '@/app/[locale]/app/user-panel/UserSettingsModal';

const PK = '89' + 'f'.repeat(62);

function mount(onDone = vi.fn()) {
  renderWithBridge(
    <UserSettingsModal
      pubkey={PK}
      meta={null}
      displayName={displayNameFor(PK, null)}
      settingsTab="profile"
      setSettingsTab={vi.fn()}
      onDone={onDone}
      onLogout={vi.fn()}
    />,
    fakeBridge({}),
  );
  return { onDone };
}

describe('UserSettingsModal', () => {
  it('filters available sections and selects the first match from the keyboard', () => {
    const choose = vi.fn();
    renderWithBridge(<UserSettingsModal pubkey={PK} meta={null} displayName="Luz" settingsTab="general"
      setSettingsTab={choose} onDone={vi.fn()} onLogout={vi.fn()} />, fakeBridge({}));
    const search = screen.getByRole('searchbox', { name: 'Search settings' });
    expect(screen.getByTestId('language-preference')).toBeVisible();
    fireEvent.change(search, { target: { value: 'zzzz' } });
    expect(screen.getByRole('status')).toHaveTextContent('No matching settings');
    fireEvent.change(search, { target: { value: 'ApPéArAnCe' } });
    expect(screen.queryByTestId('settings-nav-wallet')).toBeNull();
    fireEvent.keyDown(search, { key: 'Enter' });
    expect(choose).toHaveBeenCalledWith('appearance');
    expect(search).toHaveValue('');
  });

  it('shows the shipped channel changes alongside earlier releases', async () => {
    renderWithBridge(<UserSettingsModal pubkey={PK} meta={null} displayName="Luz" settingsTab="releases"
      setSettingsTab={vi.fn()} onDone={vi.fn()} onLogout={vi.fn()} />, fakeBridge({}));
    expect(screen.getByTestId('settings-section-releases')).toHaveTextContent('What’s new');
    const reactions = (await screen.findByText('Web · 44e214cf')).closest('article');
    expect(reactions).toHaveTextContent('Every emoji is free');
    expect(reactions).toHaveTextContent('confirm the amount');
    expect(reactions).toHaveTextContent('Signing out clears drafts');
    expect(reactions).toHaveTextContent('hold Servers');
    expect(reactions).toHaveTextContent('1500 × 500');
    const pings = screen.getByText('Web · b0fc4cab').closest('article');
    expect(pings).toHaveTextContent('Mentions in busy channels');
    expect(pings).toHaveTextContent('Mentions you skipped stay unread');
    expect(pings).toHaveTextContent('before the count appears');
    const automatic = screen.getByText('Web · 425f3aa1').closest('article');
    expect(automatic).toHaveTextContent('Reads sync by default');
    expect(automatic).toHaveTextContent('sync pauses');
    const reads = screen.getByText('Web · e2802e08').closest('article');
    expect(reads).toHaveTextContent('Available');
    expect(reads).toHaveTextContent('Communities for Android');
    expect(reads).toHaveTextContent('Sync channel reads now');
    expect(screen.getByText('Web · b670e94b').closest('article')).toHaveTextContent('Available');
    const channels = screen.getByText('Web · c998f31f').closest('article');
    expect(channels).toHaveTextContent('Available');
    expect(channels).toHaveTextContent('Search highlights matches in context');
  });

  it('closes from a neutral ghost button, not a red one', () => {
    const { onDone } = mount();
    const close = screen.getByTestId('user-settings-close');
    expect(close).toHaveAccessibleName('Close');
    expect(close.className).not.toMatch(/red|danger/);
    fireEvent.click(close);
    expect(onDone).toHaveBeenCalled();
  });

  it('the header avatar and the profile editor show the same fallback letter', async () => {
    mount();
    await screen.findByTestId('profile-appearance-editor');
    const letter = avatarInitials(null, PK).slice(0, 1);
    const fallbacks = Array.from(document.querySelectorAll('.rounded-full.bg-lc-olive')).map((el) => el.textContent);
    expect(fallbacks.length).toBeGreaterThanOrEqual(2);
    expect(new Set(fallbacks)).toEqual(new Set([letter]));
  });

  it('says "public profile", not "kind-0"', () => {
    mount();
    expect(screen.getByTestId('settings-section-profile').textContent).toContain('your public profile');
    expect(screen.getByTestId('settings-section-profile').textContent).not.toMatch(/kind/i);
  });
});
