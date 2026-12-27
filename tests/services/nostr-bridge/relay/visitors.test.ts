import { describe, it, expect, vi } from 'vitest';
import { VisitorSocket, visitorFailure, visitorFor, visitorTags } from '@/services/nostr-bridge/relay/visitors';
import { parseRelayRejection } from '@/services/nostr-bridge/publish/relay-rejection';
import { ExpiryTimer, expired, expiration } from '@/services/nostr-bridge/groups/message/expiration';
import { searchMessages } from '@/services/nostr-bridge/groups/message/search';
import { conversationDraft, updateDraftField, clearConversationDrafts } from '@/store/chat/composer-drafts';
import { useNotificationsStore } from '@/store/notifications';
import { PingsModule, type PingsContext, type PingsDeps } from '@/services/nostr-bridge/groups/message/pings';

const relay = 'wss://public.obelisk.ar';
const key = 'a'.repeat(64);
const quota = { pubkey: key, messages: 10, left: 4, interval: 30, hours: 48, characters: 500, until: 0 };
const notice = (data: object) => JSON.stringify(['NOTICE', `obelisk-visitor ${JSON.stringify(data)}`]);
function authenticate(socket: VisitorSocket) {
  socket.sent(JSON.stringify(['AUTH', { id: 'auth', pubkey: key }]));
  socket.received('["OK","auth",true,""]');
}

describe('Public visitor session', () => {
  it('drops expiring quotes and mention cards, retaining typed drafts and permanent cards', async () => {
    vi.useFakeTimers();
    const store = useNotificationsStore;
    try {
      const now = Math.floor(Date.now() / 1000);
      const entry = conversationDraft('synthetic-visitor');
      updateDraftField(entry, 'reply', null, { expiresAt: now + 2, content: 'temporary quote' });
      updateDraftField(entry, 'draft', '', 'unfinished');
      const pings = new PingsModule({ session: () => ({ pubKeyHex: key }) } as unknown as PingsContext,
        { isMuted: () => false, ensureUserMetadata: vi.fn() } as unknown as PingsDeps);
      const ev = { kind: 9, pubkey: 'c'.repeat(64), sig: '', created_at: now, content: 'hello', id: 'permanent', tags: [['h', 'chat']] };
      const opts = { relay, channelId: 'chat', reason: 'mention' as const, watching: true, where: null };
      pings.deliverGroupPing({ ...opts, ev });
      pings.deliverGroupPing({ ...opts, ev: { ...ev, id: 'temporary', tags: [...ev.tags, ['expiration', `${now + 2}`]] } });
      expect(store.getState().mentionsByRelay[relay]).toHaveLength(2);
      const storageKey = store.persist.getOptions().name;
      if (!storageKey) throw new Error('Missing notification store key');
      const persisted = localStorage.getItem(storageKey);
      expect(persisted).toContain('permanent');
      expect(persisted).not.toContain('temporary');
      await vi.advanceTimersByTimeAsync(2000);
      expect(entry.values).toEqual({ draft: 'unfinished', reply: null });
      expect(store.getState().mentionsByRelay[relay].map(row => row.id)).toEqual(['permanent']);
    } finally { clearConversationDrafts(); store.getState().reset(); vi.useRealTimers(); }
  });
  it('needs an accepted AUTH, an exact owner and an exact relay; closes on promotion', () => {
    const s = new VisitorSocket();
    s.received(notice(quota));
    expect(visitorFor(relay, key)).toBeUndefined();
    authenticate(s);
    s.received(notice({ ...quota, hours: 49 }));
    s.received(notice({ ...quota, pubkey: 'b'.repeat(64) }));
    expect(visitorFor(relay, key)).toBeUndefined();
    s.received(notice(quota));
    expect(visitorFor(`${relay}/`, key)).toEqual(quota);
    for (const url of ['wss://lacrypta-relay.obelisk.ar', 'wss://test-relay.obelisk.ar', `${relay}/other`, `${relay}.example.org`]) {
      expect(visitorTags(url, key, 100)).toEqual([]);
    }
    expect(visitorTags(relay, key, 100)).toEqual([['expiration', '172840']]);
    expect(visitorFor(relay, 'b'.repeat(64))).toBeUndefined();
    s.received(notice({ pubkey: key, messages: 0 }));
    expect(visitorFor(relay, key)).toBeUndefined();
    s.close();
  });

  it('isolates reconnects, strips the nonce from diagnostics and leaves relay access intact', () => {
    const a = new VisitorSocket(); const b = new VisitorSocket();
    authenticate(a); authenticate(b);
    b.received(notice(quota)); a.received(notice({ ...quota, left: 1 })); a.close();
    expect(visitorFor(relay, key)).toEqual(quota);
    const nonce = 'f'.repeat(32);
    const reason = visitorFailure(relay, key, `rate-limited: visitor:verify 300 ${nonce}`);
    expect(reason).toBe('rate-limited: visitor:verify 300');
    expect(parseRelayRejection(reason)).toBeNull();
    expect(visitorFor(relay, key)?.issue).toEqual({ reason: 'verify', seconds: 300, nonce });
    visitorFailure(relay, key, 'invalid: visitor:text');
    expect(visitorFor(relay, key)?.issue?.reason).toBe('text');
    expect(visitorFor(relay, key)?.issue?.nonce).toBeUndefined();
    b.close();
    expect(visitorFor(relay, key)).toBeUndefined();
  });

  it('drains due rows on a timer and never returns a stale search hit', async () => {
    vi.useFakeTimers();
    try {
      const now = Math.floor(Date.now() / 1000);
      const tags = [['expiration', String(now + 1)]];
      let rows: { expiresAt?: number }[] = [{ expiresAt: now + 2 }, {}, { expiresAt: expiration({ tags }) }];
      const timer = new ExpiryTimer(() => { rows = timer.keep(rows); });
      timer.keep(rows);
      await vi.advanceTimersByTimeAsync(1000);
      expect(rows).toHaveLength(2);
      expect(expired(expiration({ tags }))).toBe(true);
      await vi.advanceTimersByTimeAsync(1000);
      expect(rows).toEqual([{}]);
      const hit = { id: 'early', kind: 9, tags, created_at: now, content: 'sample', pubkey: key, sig: '' };
      const hits = await searchMessages({ relays: () => [relay], queryRelaysWithConfidence: async () => ({
        events: [hit, { ...hit, id: 'permanent', tags: [] }], complete: true,
      }) }, {});
      expect(hits.hits.map(h => h.id)).toEqual(['permanent']);
    } finally { vi.useRealTimers(); }
  });
});
