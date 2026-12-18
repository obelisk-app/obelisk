import { describe, expect, it, vi } from 'vitest';
import type { Event as NostrEvent } from 'nostr-tools';
import { MembershipCommands } from '@/services/nostr-bridge/groups/membership/membership-commands';

vi.mock('@/services/relay/relay-info', () => ({ fetchRelayInfo: async () => ({ pubkey: 'relay', publicEditors: [] }) }));

function commands() {
  const signAndPublish = vi.fn(
    async (template: { kind: number; content: string; tags: string[][]; created_at: number }, _relays?: unknown, _opts?: unknown): Promise<NostrEvent> =>
      ({ ...template, id: 'id', pubkey: 'me', sig: 'sig' }),
  );
  const session = { pubKeyHex: 'me', loginMethod: 'nip07' as const, relayUrl: 'wss://example.org' };
  const roster = { kind: 39002, pubkey: 'relay', tags: [['d', 'g'], ['p', 'me']], id: 'roster', sig: '', content: '', created_at: 1 };
  const query = vi.fn(async () => ({ events: [roster], complete: true }));
  return { cmd: new MembershipCommands({ signAndPublish, relays: () => [session.relayUrl], session: () => session, queryRelaysWithConfidence: query }), signAndPublish, query, roster };
}

describe('groups/membership-commands', () => {
  it('signs one NIP-29 command per call, scoped to the channel', async () => {
    const { cmd, signAndPublish } = commands();
    await cmd.joinGroup('g');
    await cmd.leaveGroup('g');
    await cmd.putUser('g', 'pk', ['admin'], { quiet: true });
    await cmd.removeUser('g', 'pk');
    await cmd.removePermission('g', 'pk', ['admin']);
    expect(signAndPublish.mock.calls.map((c) => [c[0].kind, c[0].tags])).toEqual([
      [9021, [['h', 'g']]],
      [9022, [['h', 'g']]],
      [9000, [['h', 'g'], ['p', 'pk', 'admin']]],
      [9001, [['h', 'g'], ['p', 'pk']]],
      [9006, [['h', 'g'], ['p', 'pk', 'member']]],
    ]);
    expect(signAndPublish.mock.calls[2].slice(1)).toEqual([[], { quiet: true }]);
  });

  it('does not admit on an ACK, foreign roster, or newer roster without us', async () => {
    vi.useFakeTimers();
    try {
      const { cmd, query, roster } = commands();
      query.mockResolvedValue({ complete: true, events: [roster, { ...roster, created_at: 3, pubkey: 'other' }, { ...roster, created_at: 2, tags: [['d', 'g']] }] });
      const outcome = expect(cmd.joinGroup('g', 'spent')).rejects.toMatchObject({ code: 'channel-pending' });
      await vi.runAllTimersAsync();
      await outcome;
      expect(query).toHaveBeenCalledWith(['wss://example.org'], expect.objectContaining({ authors: ['relay'], '#d': ['g'] }), expect.any(Number), { cache: 'bypass' });
    } finally { vi.useRealTimers(); }
  });

  it('binds a ban to the active relay and refuses a stale key before signing', async () => {
    const { cmd, signAndPublish } = commands();
    await expect(cmd.channelAction('g', 'pk', 'ban', 'other')).rejects.toMatchObject({ code: 'channel-denied' });
    expect(signAndPublish).not.toHaveBeenCalled();
    await cmd.channelAction('g', 'pk', 'ban', 'relay');
    expect(signAndPublish).toHaveBeenCalledWith(expect.objectContaining({ kind: 9006, tags: [['h', 'g'], ['channel-action', 'ban', 'pk', 'relay'], ['request', expect.any(String)]] }));
  });

  it('sends nothing for an empty permission list', async () => {
    const { cmd, signAndPublish } = commands();
    await cmd.removePermission('g', 'pk', []);
    expect(signAndPublish).not.toHaveBeenCalled();
  });
});
