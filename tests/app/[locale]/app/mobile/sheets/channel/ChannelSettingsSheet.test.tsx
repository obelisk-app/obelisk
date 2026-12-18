import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ChannelSettingsSheet } from '@/app/[locale]/app/mobile/sheets/channel/ChannelSettingsSheet';
import { groupFixture } from '@tests/support/mocks/nostr-bridge';
import { fakeBridge } from '@tests/support/fake-bridge';
import { renderWithBridge } from '@tests/support/render-with-bridge';
import { CodedError } from '@/utils/errors/codes';

describe('mobile channel settings', () => {
  it('publishes only the changed moderator field and keeps a denied draft', async () => {
    const group = groupFixture({ id: 'team', kind: 'voice-sfu', name: 'Team', isPublic: false, about: 'Private' });
    const editGroupMetadata = vi.fn().mockRejectedValue(new CodedError('channel-denied', 'denied'));
    const close = vi.fn();
    renderWithBridge(<ChannelSettingsSheet group={group} close={close} limited />, fakeBridge({}, { editGroupMetadata }));
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.queryByPlaceholderText('https://sfu.example.org')).not.toBeInTheDocument();
    const name = screen.getByTestId('mobile-channel-settings-name');
    fireEvent.change(name, { target: { value: 'Renamed' } });
    fireEvent.click(screen.getByTestId('mobile-channel-settings-save'));
    await waitFor(() => expect(editGroupMetadata).toHaveBeenCalledExactlyOnceWith({ groupId: 'team', name: 'Renamed' }));
    expect(await screen.findByText(/Check your role/)).toBeInTheDocument();
    expect(name).toHaveValue('Renamed');
    expect(close).not.toHaveBeenCalled();
  });
});
