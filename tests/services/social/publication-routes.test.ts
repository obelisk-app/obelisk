import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { registerBridge, unregisterBridge } from '@/services/nostr-bridge/facade/bridge-slot';
import { fakeBridge } from '@tests/support/fake-bridge';
import { invalidateRuntimeCaches } from '@/services/local-data/runtime-caches';
import { publishDelete, publishNote, publishReaction } from '@/services/social/publish';

const pool = vi.hoisted(() => ({ querySocial: vi.fn(), socialRelays: vi.fn() }));
vi.mock('@/services/social/pool', () => pool);
const owner = 'a'.repeat(64);
const note = { pubkey: 'b'.repeat(64), id: 'c'.repeat(64), kind: 1 };
const approved = ['wss://one.example', 'wss://two.example', 'wss://three.example'];
const publishEvent = vi.fn();
const lists = [
  { kind: 10002, pubkey: owner, created_at: 12, id: '1', tags: [['r', approved[0], 'write'], ['r', approved[2], 'read']] },
  { kind: 10002, pubkey: note.pubkey, created_at: 12, id: '2', tags: [['r', approved[1], 'read'], ['r', 'wss://unexpected.example']] },
];

beforeEach(() => {
  invalidateRuntimeCaches({ scope: 'account' });
  publishEvent.mockReset();
  pool.socialRelays.mockReturnValue(approved);
  pool.querySocial.mockReset().mockResolvedValue(lists);
  registerBridge(fakeBridge({ myPubkey: owner }, { publishEvent }));
});
afterEach(() => unregisterBridge());

describe('public writes', () => {
  it('adds recipient inboxes for reactions and preserves the full deletion audience', async () => {
    await publishReaction(note);
    await publishNote('hello');
    await publishDelete(note);
    expect(publishEvent.mock.calls.map(([, opts]) => opts)).toEqual([
      { mode: 'replace', extraRelays: approved.slice(0, 2) },
      { mode: 'replace', extraRelays: [approved[0]] },
      { mode: 'replace', extraRelays: approved },
    ]);
    expect(pool.querySocial).toHaveBeenCalledOnce();
  });

  it('keeps the configured public set on failed discovery', async () => {
    pool.querySocial.mockRejectedValueOnce(new Error('offline'));
    await publishReaction(note);
    expect(publishEvent).toHaveBeenCalledWith(expect.anything(), { mode: 'replace', extraRelays: approved });
  });

  it.each(['account', 'relays'])('stops before signing if the %s changes during discovery', async change => {
    pool.querySocial.mockImplementationOnce(async () => {
      if (change === 'account') registerBridge(fakeBridge({ myPubkey: note.pubkey }));
      else pool.socialRelays.mockReturnValue(approved.slice(1));
      return lists;
    });
    await expect(publishReaction(note)).rejects.toMatchObject({ name: 'AbortError' });
    expect(publishEvent).not.toHaveBeenCalled();
  });
});
