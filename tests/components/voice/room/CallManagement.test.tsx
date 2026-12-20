import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { fakeBridge } from '@tests/support/fake-bridge';
import { userMetadataFixture } from '@tests/support/mocks/nostr-bridge';
import { renderWithBridge } from '@tests/support/render-with-bridge';
import CallManagement from '@/components/voice/room/CallManagement';

afterEach(cleanup);

it('identifies the guest and requires confirmation for both host actions', () => {
  const pk = 'a'.repeat(64);
  const remove = vi.fn();
  const leave = vi.fn();
  renderWithBridge(<CallManagement guests={[pk]} remove={remove} leave={leave} />, fakeBridge({
    userMetadata: { [pk]: userMetadataFixture({ pubkey: pk, displayName: 'Alicia', picture: 'https://example.org/avatar.jpg' }) },
  }));
  fireEvent.click(screen.getByRole('button', { name: 'Manage call' }));
  expect(screen.getByText('Alicia')).toBeInTheDocument();
  fireEvent.error(screen.getByAltText('Alicia'));
  expect(screen.getByText('A')).toBeInTheDocument();
  fireEvent.click(screen.getByTestId(`remove-guest-${pk}`));
  expect(remove).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Remove Alicia from this call'));
  expect(remove).toHaveBeenCalledWith(pk);
  fireEvent.click(screen.getByText('End call for everyone'));
  expect(leave).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Confirm end for everyone'));
  expect(leave).toHaveBeenCalledTimes(1);
});
