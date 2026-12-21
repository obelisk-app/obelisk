import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { InboxScreen } from '@/app/[locale]/app/mobile/screens/inbox/InboxScreen';
import { useNotificationsStore } from '@/store/notifications';
import { useReadStateStore } from '@/store/read-state';
import { fakeBridge } from '@tests/support/fake-bridge';
import { renderWithBridge } from '@tests/support/render-with-bridge';

const pool = vi.hoisted(() => ({ querySocial: vi.fn(), subscribeSocial: vi.fn() }));
vi.mock('@/services/social/pool', async importOriginal => ({ ...await importOriginal<typeof import('@/services/social/pool')>(), ...pool }));
vi.mock('@/hooks/social/profile/useAuthor', () => ({ useAuthor: () => ({ displayName: 'Ana' }) }));
vi.mock('@/components/social/note/NoteThread', () => ({ default: ({ noteId }: { noteId: string }) => <div>{noteId}</div> }));
const me = 'a'.repeat(64), author = 'b'.repeat(64), target = 'c'.repeat(64);
const reaction = { kind: 7, pubkey: author, id: 'd'.repeat(64), created_at: 100, content: '🔥', tags: [['e', target], ['p', me]] };
const stop = vi.fn();

beforeEach(() => {
  stop.mockClear();
  useReadStateStore.setState({ inboxLastReadAt: 123 });
  useNotificationsStore.setState({ socialSeen: undefined });
  pool.querySocial.mockReset().mockResolvedValue([]);
  pool.subscribeSocial.mockReset().mockImplementation((_, receive, opts) => {
    receive(reaction);
    receive(reaction);
    receive({ ...reaction, id: 'e'.repeat(64), content: '👍' });
    opts.onEose();
    return stop;
  });
});

function mount() {
  return renderWithBridge(<InboxScreen go={vi.fn()} selectGroup={vi.fn()} selectPeer={vi.fn()} />, fakeBridge({ myPubkey: me }));
}

describe('mobile activity', () => {
  it('opens a reaction target, returns to Social, and marks just this stream', async () => {
    const view = mount();
    fireEvent.click(screen.getByTestId('inbox-tab-social'));
    fireEvent.click(await screen.findByText('🔥'));
    expect(await screen.findByText(target)).toBeInTheDocument();
    expect(useNotificationsStore.getState().socialSeen).toEqual([reaction.id]);
    fireEvent.click(screen.getByTestId('inline-reader-back'));
    expect(await screen.findByTestId('inbox-tab-social')).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByTitle('Mark all read'));
    expect(useNotificationsStore.getState().socialSeen).toHaveLength(2);
    expect(useReadStateStore.getState().inboxLastReadAt).toBe(123);
    fireEvent.click(screen.getByTestId('inbox-tab-mine'));
    expect(screen.queryByTitle('Mark all read')).toBeNull();
    await waitFor(() => expect(pool.querySocial).toHaveBeenCalledTimes(2));
    view.unmount();
    expect(stop).toHaveBeenCalledOnce();
  });

  it('retries history after a failed read and cancels the old filter', async () => {
    mount();
    await waitFor(() => expect(pool.subscribeSocial).toHaveBeenCalledOnce());
    pool.querySocial.mockRejectedValueOnce(new Error('offline'));
    fireEvent.click(screen.getByTestId('inbox-tab-mine'));
    fireEvent.click(await screen.findByRole('button', { name: 'Retry' }));
    expect(pool.querySocial.mock.calls.at(-2)?.[1].read.signal.aborted).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Zaps' }));
    expect(pool.querySocial.mock.calls.at(-1)?.[0][0]['#P']).toEqual([me]);
    expect(await screen.findByText(/Check your wallet/)).toBeInTheDocument();
  });
});
