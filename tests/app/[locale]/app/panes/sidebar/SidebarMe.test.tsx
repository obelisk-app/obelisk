/**
 * The account pill at the foot of the sidebar: the name it shows, and the
 * settings panel it opens, from the gear or from an "open settings" request
 * anywhere in the app. The panel itself is stubbed.
 */
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { fakeBridge } from '@tests/support/fake-bridge';
import { renderWithBridge } from '@tests/support/render-with-bridge';
import { BRIDGE_MOCK_PUBKEY, userMetadataFixture } from '@tests/support/mocks/nostr-bridge';
import { openSettings } from '@/services/settings/open-settings';
import type { JsUserMetadata } from '@/services/nostr-bridge';
import { avatarInitials } from '@/utils/identity/display-name';
import { shortNpubLabel } from '@/utils/identity/short-npub';
import { ConfirmDialogHost } from '@/components/ui/overlays/ConfirmDialog';

vi.mock('@/app/[locale]/app/user-panel/UserPanel', () => ({
  default: ({ initialTab, initialEditing, isMe, onClose }: { initialTab: string; initialEditing: boolean; isMe: boolean; onClose: () => void }) => (
    <div data-testid="user-panel" data-tab={initialTab} data-editing={String(initialEditing)} data-me={String(isMe)}>
      <button type="button" onClick={onClose}>close panel</button>
    </div>
  ),
}));

import { SidebarMe } from '@/app/[locale]/app/panes/sidebar/SidebarMe';

function mount(meta: Partial<JsUserMetadata> | null = null, seed: Record<string, unknown> = {}) {
  const userMetadata = meta ? { [BRIDGE_MOCK_PUBKEY]: userMetadataFixture(meta) } : {};
  return renderWithBridge(<SidebarMe />, fakeBridge({ userMetadata, ...seed }));
}

describe('SidebarMe', () => {
  it('keeps sign-out separate from the gear and asks before clearing the active session', async () => {
    const logout = vi.fn().mockResolvedValue(undefined);
    const bridge = fakeBridge({}, { logout });
    renderWithBridge(<><SidebarMe collapsible /><ConfirmDialogHost /></>, bridge, { locale: 'es' });
    const button = screen.getByTestId('sidebar-logout');
    expect(button).toHaveAccessibleName('Cerrar sesión');
    expect(button).toHaveAttribute('aria-haspopup', 'dialog');
    button.focus();
    fireEvent.click(button);
    expect(screen.queryByTestId('user-panel')).toBeNull();
    expect(screen.getByRole('alertdialog')).toHaveTextContent(shortNpubLabel(BRIDGE_MOCK_PUBKEY));
    expect(screen.getByRole('alertdialog')).toHaveTextContent('borradores');
    expect(screen.getByTestId('confirm-dialog-cancel')).toHaveFocus();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(button).toHaveFocus();
    expect(logout).not.toHaveBeenCalled();
    fireEvent.click(button);
    fireEvent.click(screen.getByTestId('confirm-dialog-confirm'));
    await waitFor(() => expect(logout).toHaveBeenCalledOnce());
  });

  it('ignores a stale confirmation after changing accounts', async () => {
    const logout = vi.fn();
    const bridge = fakeBridge({}, { logout });
    renderWithBridge(<><SidebarMe /><ConfirmDialogHost /></>, bridge);
    fireEvent.click(screen.getByTestId('sidebar-logout'));
    act(() => bridge.stores.myPubkey.set('b'.repeat(64)));
    await act(async () => fireEvent.click(screen.getByTestId('confirm-dialog-confirm')));
    expect(logout).not.toHaveBeenCalled();
  });

  it('ignores a stale confirmation if the same account starts a new session', async () => {
    const logout = vi.fn();
    let changeGeneration!: (generation: number) => void;
    const bridge = fakeBridge({}, { logout, subscribeSessionGeneration: cb => {
      changeGeneration = cb;
      return () => {};
    } });
    renderWithBridge(<><SidebarMe /><ConfirmDialogHost /></>, bridge);
    fireEvent.click(screen.getByTestId('sidebar-logout'));
    act(() => changeGeneration(1));
    await act(async () => fireEvent.click(screen.getByTestId('confirm-dialog-confirm')));
    expect(logout).not.toHaveBeenCalled();
  });

  it('renders nothing when signed out', () => {
    const { container } = mount(null, { myPubkey: null });
    expect(container.innerHTML).toBe('');
  });

  it('shows the display name, else the name, else "You"', () => {
    const { unmount } = mount({ displayName: 'Ana', name: 'ana' });
    expect(screen.getByTestId('sidebar-profile-button').textContent).toContain('Ana');
    unmount();
    const second = mount({ name: 'ana' });
    expect(screen.getByTestId('sidebar-profile-button').textContent).toContain('ana');
    second.unmount();
    mount();
    expect(screen.getByTestId('sidebar-profile-button').textContent).toContain('You');
  });

  it('shows a NIP-05 without the "_@" of a root identifier', () => {
    mount({ nip05: '_@example.com' });
    expect(screen.getByTestId('sidebar-profile-handle').textContent).toBe('example.com');
  });

  it('the gear opens the panel on general settings, and it closes', () => {
    mount();
    fireEvent.click(screen.getByTestId('user-settings-button'));
    const panel = screen.getByTestId('user-panel');
    expect(panel.dataset).toMatchObject({ tab: 'general', editing: 'true', me: 'true' });
    fireEvent.click(screen.getByText('close panel'));
    expect(screen.queryByTestId('user-panel')).toBeNull();
  });

  it('an open-settings request opens the panel on that section, then a gear click lands on general again', () => {
    mount();
    act(() => openSettings('relays'));
    expect(screen.getByTestId('user-panel').dataset.tab).toBe('relays');
    fireEvent.click(screen.getByText('close panel'));
    fireEvent.click(screen.getByTestId('user-settings-button'));
    expect(screen.getByTestId('user-panel').dataset.tab).toBe('general');
  });

  it('the avatar fallback is the shared one-letter recipe: the name, else the npub, never hex', () => {
    const { unmount } = mount({ displayName: 'Ana' });
    expect(screen.getByTestId('sidebar-profile-button').firstElementChild?.textContent).toBe('A');
    unmount();
    mount();
    const letter = avatarInitials(null, BRIDGE_MOCK_PUBKEY).slice(0, 1);
    expect(screen.getByTestId('sidebar-profile-button').firstElementChild?.textContent).toBe(letter);
  });
});
