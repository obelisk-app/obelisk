import { afterEach, expect, it, vi } from 'vitest';
import { KIND_NIP78_APP_DATA, KIND_SFU_CONTROL, KIND_VOICE_PRESENCE, KIND_VOICE_SIGNAL } from '@/constants/nostr/nip-kinds';
import type { BridgeContext } from '@/services/nostr-bridge/facade/context';
import { PublishModule, type PublishDeps } from '@/services/nostr-bridge/publish/publish';
import { resetSignerQueue } from '@/services/nostr-bridge/session/signer-queue';

const url = 'wss://origin.example/';
const pubkey = 'a'.repeat(64);
const receipt = { kind: KIND_NIP78_APP_DATA, id: 'b'.repeat(64), pubkey, created_at: 1, content: 'fixture', tags: [], sig: 'test' };
const refused = [{ url, status: 'rejected', reason: 'restricted: unavailable' }];
const timeout = [{ url, status: 'timeout', reason: null }];
const ok = [{ url, status: 'ok', reason: null }];
const presence = { ...receipt, kind: KIND_VOICE_PRESENCE, tags: [['e', 'room'], ['browser-host', pubkey]] };
const origin = { mode: 'replace' as const, extraRelays: [url], authRetryOnRestricted: true };

function setup() {
  let active = true;
  const retired = () => { active = false; };
  const assertCurrent = () => { if (!active) throw new DOMException('Session ended', 'AbortError'); };
  const session = { pubKeyHex: pubkey, loginMethod: 'nip07', relayUrl: url };
  const access = vi.fn();
  const publish = vi.fn();
  const localPresence = vi.fn();
  const relays = vi.fn(() => ['wss://ORIGIN.example']);
  const authAndRepublish = vi.fn();
  const publisher = new PublishModule(
    { session: () => session, relays, setRelayAccess: access, setRelayAccessDeferred: access } as unknown as BridgeContext,
    { hub: { publish, onStatus: () => () => {} }, getAuthSigner: () => vi.fn(), onPublished: localPresence, authAndRepublish } as unknown as PublishDeps,
  );
  return { publisher, publish, access, retired, localPresence, relays, authAndRepublish, options: { quiet: true, assertCurrent } };
}

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); resetSignerQueue(); });

it.each([KIND_SFU_CONTROL, KIND_VOICE_SIGNAL])('drops queued voice kind %i before it reaches the extension', async kind => {
  const { publisher, publish, retired, options } = setup();
  const signEvent = vi.fn();
  vi.stubGlobal('nostr', { signEvent });
  const pending = publisher.publishEvent({ kind, content: '{}', tags: [] }, { ...options, mode: 'replace', extraRelays: [url] });
  retired();
  await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  expect(signEvent).not.toHaveBeenCalled();
  expect(publish).not.toHaveBeenCalled();
});

it('does not ingest a beacon locally if its owner changes during approval', async () => {
  const { publisher, publish, retired, localPresence, options } = setup();
  const beacon = { ...receipt, kind: KIND_VOICE_PRESENCE };
  vi.stubGlobal('nostr', { signEvent: async () => { retired(); return beacon; } });
  await expect(publisher.publishEvent(beacon, { ...options, mode: 'replace', extraRelays: [url] }))
    .rejects.toMatchObject({ name: 'AbortError' });
  expect(localPresence).not.toHaveBeenCalled();
  expect(publish).not.toHaveBeenCalled();
});

it('keeps refused presence out of the local roster and allows a successful retry', async () => {
  const { publisher, publish, localPresence, options, authAndRepublish } = setup();
  vi.stubGlobal('nostr', { signEvent: async () => presence });
  publish.mockResolvedValueOnce(refused).mockResolvedValueOnce(ok);
  authAndRepublish.mockResolvedValueOnce(null);
  await expect(publisher.publishEvent(presence, { ...options, ...origin })).rejects.toThrow(/restricted/);
  expect(localPresence).not.toHaveBeenCalled();
  await publisher.publishEvent(presence, { ...options, ...origin });
  expect(localPresence).toHaveBeenCalledExactlyOnceWith(presence);
});

it('waits for delayed voice admission past the short ephemeral send deadline', async () => {
  vi.useFakeTimers();
  const { publisher, publish, options, authAndRepublish } = setup();
  publish.mockImplementationOnce(() => new Promise(resolve => setTimeout(() => resolve(refused), 1200)));
  authAndRepublish.mockResolvedValueOnce(null);
  const admission = publisher.publishSignedEvent(presence, [url], { ...options, authRetryOnRestricted: true });
  const outcome = admission.then(() => 'admitted', error => (error as Error).message);
  await vi.advanceTimersByTimeAsync(1300);
  expect(await outcome).toMatch(/restricted/);
  expect(authAndRepublish).toHaveBeenCalledExactlyOnceWith(url, presence);
});

it('does not mark the same room live on the relay browsed while a pinned beacon was in flight', async () => {
  const { publisher, publish, relays, localPresence, options } = setup();
  vi.stubGlobal('nostr', { signEvent: async () => presence });
  publish.mockImplementationOnce(async () => { relays.mockReturnValue(['wss://other.example']); return ok; });
  await publisher.publishEvent(presence, { ...options, ...origin });
  expect(publish).toHaveBeenCalledWith(expect.objectContaining({ relays: [url] }));
  expect(localPresence).not.toHaveBeenCalled();
});

it('ignores accepted presence when the session expires while awaiting the relay', async () => {
  const { publisher, publish, retired, localPresence, options } = setup();
  vi.stubGlobal('nostr', { signEvent: async () => presence });
  publish.mockImplementationOnce(async () => { retired(); return ok; });
  await expect(publisher.publishEvent(presence, { ...options, ...origin })).rejects.toMatchObject({ name: 'AbortError' });
  expect(localPresence).not.toHaveBeenCalled();
});

it('still releases a terminal beacon without waiting for a silent relay', async () => {
  vi.useFakeTimers();
  const { publisher, publish, options } = setup();
  const terminal = { ...presence, tags: [...presence.tags, ['status', 'left']] };
  publish.mockImplementationOnce(() => new Promise(resolve => setTimeout(() => resolve(ok), 4000)));
  const done = vi.fn();
  const leave = publisher.publishSignedEvent(terminal, [url], options).then(done);
  await vi.advanceTimersByTimeAsync(800);
  expect(done).toHaveBeenCalledExactlyOnceWith(terminal);
  await vi.advanceTimersByTimeAsync(3200);
  await leave;
});

it('cancels a beacon AUTH retry when the refusal follows an account change', async () => {
  const { publisher, publish, retired, access, authAndRepublish, options } = setup();
  publish.mockImplementationOnce(async () => { retired(); return refused; });
  const beacon = { ...receipt, kind: KIND_VOICE_PRESENCE };
  await expect(publisher.publishSignedEvent(beacon, [url], { ...options, authRetryOnRestricted: true }))
    .rejects.toMatchObject({ name: 'AbortError' });
  expect(publish).toHaveBeenCalledTimes(1);
  expect(access).not.toHaveBeenCalled();
  expect(authAndRepublish).not.toHaveBeenCalled();
});

it('does not retry a timed out receipt after the account stops syncing', async () => {
  const { publisher, publish, retired, options } = setup();
  publish.mockResolvedValueOnce(timeout);
  const pending = publisher.publishSignedEvent(receipt, [url], options);
  retired();
  await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  expect(publish).toHaveBeenCalledTimes(1);
});

it('drops an already signed receipt from a retired scope before sending it', async () => {
  const { publisher, publish, retired, options } = setup();
  retired();
  await expect(publisher.publishSignedEvent(receipt, [url], options)).rejects.toMatchObject({ name: 'AbortError' });
  expect(publish).not.toHaveBeenCalled();
});

it.each([false, true])('keeps a late receipt refusal out of the next account (retry: %s)', async retry => {
  const { publisher, publish, access, retired, options } = setup();
  if (retry) publish.mockResolvedValueOnce(timeout);
  publish.mockImplementationOnce(async () => { retired(); return refused; });
  await expect(publisher.publishSignedEvent(receipt, [url], options)).rejects.toMatchObject({ name: 'AbortError' });
  expect(publish).toHaveBeenCalledTimes(retry ? 2 : 1);
  expect(access).not.toHaveBeenCalled();
});

it('reports a refusal when the original scope is still active', async () => {
  const { publisher, publish, access, options } = setup();
  publish.mockResolvedValueOnce(refused);
  await expect(publisher.publishSignedEvent(receipt, [url], options)).rejects.toThrow('restricted: unavailable');
  expect(access).toHaveBeenCalledExactlyOnceWith(url, 'restricted');
});
