import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { fakeBridge } from '@tests/support/fake-bridge';
import { renderWithBridge } from '@tests/support/render-with-bridge';
import { ChannelRoles } from '@/components/chat/members/ChannelRoles';
import { safeNpub } from '@/utils/identity/short-npub';

describe('ChannelRoles', () => {
  const member = '1'.repeat(64);
  const banned = '2'.repeat(64);
  const rights = { relayKey: '3'.repeat(64), editors: [], banned: [banned], canEdit: false, publicPolicy: null };

  it('searches and confirms precisely one scoped action without signing on browse or cancel', async () => {
    const channelAction = vi.fn().mockResolvedValue(undefined);
    renderWithBridge(<ChannelRoles groupId="chat" admins={new Set()} members={[member]} rights={rights} />, fakeBridge({}, { channelAction }));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: safeNpub(member) } });
    expect(screen.queryByText('Lift ban')).not.toBeInTheDocument();
    fireEvent.click(screen.getByText('Ban'));
    expect(screen.getByText(/Public messages stay visible/)).toBeInTheDocument();
    fireEvent.click(screen.getByText('Cancel'));
    fireEvent.click(screen.getByText('Make moderator'));
    expect(channelAction).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Make moderator'));
    await waitFor(() => expect(channelAction).toHaveBeenCalledExactlyOnceWith('chat', member, 'grant-editor', rights.relayKey));
  });

  it('protects the last admin and filters by channel grant', () => {
    const admin = '4'.repeat(64);
    renderWithBridge(<ChannelRoles groupId="chat" admins={new Set([admin])} members={[admin, member]} rights={{ ...rights, editors: [member] }} />, fakeBridge());
    expect(screen.queryByText('Remove admin')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Moderator · 1' }));
    expect(screen.getByText('Remove moderator')).toBeInTheDocument();
    expect(screen.queryByText('Lift ban')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Banned · 1' }));
    expect(screen.getByText('Lift ban')).toBeInTheDocument();
    expect(screen.queryByText('Remove moderator')).not.toBeInTheDocument();
  });
});
