import { expect, it, vi } from 'vitest';
import type { Event as NostrEvent } from 'nostr-tools';
import type { BridgeContext } from '@/services/nostr-bridge/facade/context';
import { PublishModule, type PublishDeps } from '@/services/nostr-bridge/publish/publish';
import { signForSession } from '@/services/nostr-bridge/publish/publish-sign';

vi.mock('@/services/nostr-bridge/publish/publish-sign', () => ({ signForSession: vi.fn() }));

it('cancels a like when the feed relay selection changes during signer approval', async () => {
  const session = { pubKeyHex: 'a'.repeat(64), loginMethod: 'nip07' as const, relayUrl: 'wss://group.example.com' };
  const publisher = new PublishModule({ session: () => session } as BridgeContext, {} as PublishDeps);
  const publish = vi.spyOn(publisher, 'publishSignedEvent').mockImplementation(async event => event);
  const template = { kind: 7, content: '+', tags: [['e', 'b'.repeat(64)]], created_at: 1 };
  vi.mocked(signForSession).mockResolvedValueOnce({ ...template, pubkey: session.pubKeyHex, id: 'id', sig: 'sig' });
  let current = true;
  const pending = publisher.publishEvent(template, { quiet: true, extraRelays: ['wss://feed.example'], mode: 'replace',
    assertCurrent: () => { if (!current) throw new DOMException('Relay selection changed', 'AbortError'); },
  });
  current = false;
  await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  expect(publish).not.toHaveBeenCalled();
});

it('never forwards a signed channel invite to the relay selected during approval', async () => {
  const session = { pubKeyHex: 'a'.repeat(64), loginMethod: 'nip07' as const, relayUrl: 'wss://first.example.com' };
  const ctx = { session: () => session, relays: () => [session.relayUrl] } as BridgeContext;
  const publisher = new PublishModule(ctx, {} as PublishDeps);
  const publish = vi.spyOn(publisher, 'publishSignedEvent').mockImplementation(async (event) => event);
  const template = { kind: 9021, content: '', tags: [['h', 'team'], ['code', 'fixture']], created_at: 1 };
  vi.mocked(signForSession).mockResolvedValueOnce({ ...template, pubkey: session.pubKeyHex, id: 'id', sig: 'sig' });
  const pending = publisher.signAndPublish(template);
  session.relayUrl = 'wss://second.example.com';
  await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  expect(publish).not.toHaveBeenCalled();
});

it.each(['account', 'generation', 'signer'] as const)('never publishes when the %s changes while signing', async (change) => {
  let resolve!: (event: NostrEvent) => void;
  vi.mocked(signForSession).mockReturnValue(new Promise((done) => { resolve = done; }));
  let session = { pubKeyHex: 'a'.repeat(64), loginMethod: 'nip07' as const, relayUrl: 'wss://relay.example.com' };
  const ctx = { session: () => session, relays: () => [session.relayUrl] } as BridgeContext;
  const publisher = new PublishModule(ctx, {} as PublishDeps);
  const publish = vi.spyOn(publisher, 'publishSignedEvent').mockImplementation(async (event) => event);
  let current = true;
  const pending = publisher.signAndPublish({ kind: 0, content: '{}', tags: [], created_at: 1 }, {}, { assertCurrent: () => {
    if (!current) throw new DOMException('Replaced', 'AbortError');
  } });
  const result = pending.catch((error: Error) => error.name);
  if (change === 'account') session = { ...session };
  if (change === 'generation') current = false;
  resolve({ pubkey: change === 'signer' ? 'b'.repeat(64) : session.pubKeyHex, kind: 0, content: '{}', tags: [], created_at: 1, id: 'a'.repeat(64), sig: 'a'.repeat(128) });
  expect(await result).toBe('AbortError');
  expect(publish).not.toHaveBeenCalled();
});
