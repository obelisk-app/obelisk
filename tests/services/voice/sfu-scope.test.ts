import { afterEach, expect, it, vi } from 'vitest';
import type { Event } from 'nostr-tools';
import { fakeBridge } from '@tests/support/fake-bridge';
import { registerBridge, unregisterBridge } from '@/services/nostr-bridge/facade/bridge-slot';
import { KIND_NIP78_APP_DATA, KIND_SFU_ADVERTISE } from '@/constants/nostr/nip-kinds';
import { ensureAdvertisementSub, newestAdvertisement, resetDiscovery } from '@/services/voice/sfu-discovery';
import { __testing, ensureSfuPinSub, getSfuPin, resolveSfuPin } from '@/services/voice/sfu-pin';
import { pickSfu } from '@/services/voice/sfu-control';

afterEach(() => {
  resetDiscovery();
  __testing.reset();
  unregisterBridge();
});

it('retires pins, advertisements and pending callbacks before using a homonymous room elsewhere', async () => {
  const origin = 'wss://one.example';
  const callbacks: ((e: Event) => void)[] = [];
  const release = vi.fn();
  const bridge = fakeBridge({ currentRelayUrl: origin }, {
    subscribeFilter: (_, sink) => { callbacks.push(sink); return release; },
  });
  registerBridge(bridge);
  const open = async () => {
    await ensureSfuPinSub('lobby');
    await ensureAdvertisementSub();
  };
  const deliver = (index: number, id: string, time: number) => {
    const pubkey = id.repeat(64);
    const pin = { pubkey, url: 'https://sfu.example' };
    const event = { pubkey, content: JSON.stringify(pin), tags: [], id: pubkey, sig: '', created_at: time };
    callbacks[index]({ ...event, kind: KIND_NIP78_APP_DATA });
    callbacks[index + 1]({ ...event, kind: KIND_SFU_ADVERTISE });
  };
  await open();
  await open();
  expect(callbacks).toHaveLength(2);
  deliver(0, 'a', 20);
  expect((await pickSfu('lobby', origin))?.pubkey).toBe('a'.repeat(64));
  const pending = resolveSfuPin('lobby');
  bridge.stores.currentRelayUrl.set('wss://two.example');
  expect(release).toHaveBeenCalledTimes(2);
  expect(getSfuPin('lobby')).toBeNull();
  expect(newestAdvertisement()).toBeNull();
  await open();
  deliver(2, 'b', 10);
  deliver(0, 'a', 30);
  expect(await pending).toBeNull();
  expect(await pickSfu('lobby', origin)).toBeNull();
  expect((await pickSfu('lobby'))?.pubkey).toBe('b'.repeat(64));
  expect(newestAdvertisement()?.pubkey).toBe('b'.repeat(64));
});
