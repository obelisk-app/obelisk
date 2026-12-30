import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { finalizeEvent, generateSecretKey, getPublicKey } from 'nostr-tools';
import { fakeBridge } from '@tests/support/fake-bridge';
import type { BridgeImpl } from '@/services/nostr-bridge';
import { registerBridge, unregisterBridge } from '@/services/nostr-bridge/facade/bridge-slot';
import { pageRelayHub } from '@/services/nostr-bridge';
import { enterInviteRelay, redeemInvite, steerToInviteRelay } from '@/services/relay/relay-invite';
import { markRedeemed, readStoredInvite, storeInvite } from '@/services/relay/relay-invite-storage';
import { KIND_RELAY_INVITE_CLAIM } from '@/constants/nostr/nip-kinds';

const RELAY = 'wss://public.obelisk.ar';
const key = generateSecretKey();
const owner = getPublicKey(key);
const signEventTemplate = vi.fn(async (t: { kind: number; tags: string[][]; content: string; created_at?: number }) =>
  finalizeEvent({ ...t, created_at: t.created_at ?? 0 }, key));

beforeEach(() => {
  localStorage.clear();
  signEventTemplate.mockClear();
  registerBridge(fakeBridge({ myPubkey: owner, currentRelayUrl: RELAY }, { signEventTemplate }));
  storeInvite('code-1', RELAY);
});
afterEach(() => {
  unregisterBridge();
  vi.restoreAllMocks();
});

function relayAnswers(status: 'ok' | 'rejected' | 'timeout', reason: string | null) {
  return vi.spyOn(pageRelayHub(), 'publish').mockResolvedValue([{ url: RELAY, status, reason } as never]);
}

describe('redeemInvite', () => {
  it('sends the claim to the invite relay only, without AUTH, and records the key on OK', async () => {
    const publish = relayAnswers('ok', null);
    const outcome = await redeemInvite(readStoredInvite()!, owner);
    expect(outcome).toEqual({ status: 'admitted' });
    const spec = publish.mock.calls[0][0];
    expect(spec.relays).toEqual([RELAY]);
    expect(spec.authMode).toBe('never');
    expect(spec.event.kind).toBe(KIND_RELAY_INVITE_CLAIM);
    expect(spec.event.tags).toEqual([['claim', 'code-1']]);
    expect(readStoredInvite()?.redeemed).toEqual([owner]);
  });

  it('drops a code the relay says is gone for good', async () => {
    relayAnswers('rejected', 'restricted: invite exhausted: this code has no uses left');
    expect(await redeemInvite(readStoredInvite()!, owner)).toEqual({ status: 'dead', reason: 'exhausted' });
    expect(readStoredInvite()).toBeNull();
  });

  it('tries a stale or unanswered claim once more, freshly signed, then keeps the code', async () => {
    signEventTemplate.mockClear();
    const publish = relayAnswers('ok', 'no ack (ephemeral kind)');
    expect((await redeemInvite(readStoredInvite()!, owner, 0)).status).toBe('retry');
    expect(publish).toHaveBeenCalledTimes(2);
    publish.mockReset().mockResolvedValue([{ url: RELAY, status: 'rejected', reason: 'restricted: invite stale: clock' } as never]);
    expect((await redeemInvite(readStoredInvite()!, owner, 0)).status).toBe('retry');
    expect(publish).toHaveBeenCalledTimes(2);
    expect(signEventTemplate).toHaveBeenCalledTimes(4);
    expect(readStoredInvite()).toEqual({ code: 'code-1', relay: RELAY, redeemed: [] });
  });

  it('is let in by the second try after a stale first one', async () => {
    const publish = vi.spyOn(pageRelayHub(), 'publish')
      .mockResolvedValueOnce([{ url: RELAY, status: 'rejected', reason: 'restricted: invite stale: clock' } as never])
      .mockResolvedValueOnce([{ url: RELAY, status: 'ok', reason: null } as never]);
    expect(await redeemInvite(readStoredInvite()!, owner, 0)).toEqual({ status: 'admitted' });
    expect(publish).toHaveBeenCalledTimes(2);
    expect(readStoredInvite()?.redeemed).toEqual([owner]);
  });

  it('does not retry a refusal that is not about time', async () => {
    const publish = relayAnswers('rejected', 'restricted: This pubkey is blocked from this relay');
    expect((await redeemInvite(readStoredInvite()!, owner, 0)).status).toBe('retry');
    expect(publish).toHaveBeenCalledOnce();
  });
});

describe('browser choice on Android', () => {
  beforeEach(() => { storeInvite('DemoInvite1234567890', RELAY, true); });
  it('requires review, drops a declined link and never signs on cancel', async () => {
    const publish = relayAnswers('ok', null);
    expect(await redeemInvite(readStoredInvite()!, owner)).toEqual({ status: 'cancelled' });
    expect(await redeemInvite(readStoredInvite()!, owner, 0, async () => false)).toEqual({ status: 'cancelled' });
    expect(readStoredInvite()).toBeNull();
    expect(signEventTemplate).not.toHaveBeenCalled();
    expect(publish).not.toHaveBeenCalled();
  });
  it('sends the confirmed identity to the issuer and keeps review for later keys', async () => {
    const publish = relayAnswers('ok', null);
    const review = vi.fn(async () => true);
    expect(await redeemInvite(readStoredInvite()!, owner, 0, review)).toEqual({ status: 'admitted' });
    expect(review).toHaveBeenCalledOnce();
    expect(publish).toHaveBeenCalledOnce();
    expect(publish.mock.calls[0][0]).toMatchObject({ relays: [RELAY], event: { pubkey: owner }, authMode: 'never' });
    expect(readStoredInvite()).toMatchObject({ redeemed: [owner], review: true });
  });
  it.each(['issuer', 'account', 'link'])('cancels when the %s changes during review', async (change) => {
    const bridge = fakeBridge({ myPubkey: owner, currentRelayUrl: RELAY }, { signEventTemplate });
    registerBridge(bridge);
    const review = async () => {
      if (change === 'link') storeInvite('new-code', RELAY, true);
      if (change === 'account') bridge.stores.myPubkey.set('cd'.repeat(32));
      if (change === 'issuer') { bridge.stores.currentRelayUrl.set('wss://other.example'); bridge.stores.currentRelayUrl.set(RELAY); }
      return true;
    };
    expect(await redeemInvite(readStoredInvite()!, owner, 0, review)).toEqual({ status: 'cancelled' });
    expect(signEventTemplate).not.toHaveBeenCalled();
    if (change === 'link') expect(readStoredInvite()?.code).toBe('new-code');
  });
  it('cannot publish a stale signature for a replaced invitation', async () => {
    const publish = relayAnswers('ok', null);
    signEventTemplate.mockImplementationOnce(async t => {
      storeInvite('another', RELAY, true);
      return finalizeEvent({ ...t, created_at: t.created_at ?? 0 }, key);
    });
    expect(await redeemInvite(readStoredInvite()!, owner, 0, async () => true)).toEqual({ status: 'cancelled' });
    expect(publish).not.toHaveBeenCalled();
    expect(readStoredInvite()?.code).toBe('another');
  });
  it('ignores an acknowledgement from a different issuer', async () => {
    vi.spyOn(pageRelayHub(), 'publish').mockResolvedValue([{ url: 'wss://other.example', status: 'ok' } as never]);
    expect((await redeemInvite(readStoredInvite()!, owner, 0, async () => true)).status).toBe('retry');
    expect(readStoredInvite()?.redeemed).toEqual([]);
  });

  it('does not let a same-key login inherit the old confirmation', async () => {
    let generation = 1;
    registerBridge(fakeBridge({ myPubkey: owner, currentRelayUrl: RELAY }, { signEventTemplate, getSessionGeneration: () => generation }));
    const result = await redeemInvite(readStoredInvite()!, owner, 0, async () => { generation++; return true; });
    expect(result.status).toBe('cancelled');
    expect(signEventTemplate).not.toHaveBeenCalled();
  });

  it('rejects an altered signature without publishing or recording admission', async () => {
    const publish = relayAnswers('ok', null);
    signEventTemplate.mockImplementationOnce(async t => {
      const event = finalizeEvent({ ...t, created_at: t.created_at ?? 0 }, key);
      event.sig = '00'.repeat(64);
      return event;
    });
    await expect(redeemInvite(readStoredInvite()!, owner, 0, async () => true)).rejects.toThrow('Unexpected invitation signature');
    expect(publish).not.toHaveBeenCalled();
    expect(readStoredInvite()?.redeemed).toEqual([]);
  });

  it.each(['ok', 'rejected'] as const)('ignores a late %s for a link since replaced', async status => {
    vi.spyOn(pageRelayHub(), 'publish').mockImplementation(async () => {
      storeInvite('next', RELAY, true);
      return [{ url: RELAY, status, reason: status === 'ok' ? null : 'restricted: invite expired' } as never];
    });
    expect(await redeemInvite(readStoredInvite()!, owner, 0, async () => true)).toEqual({ status: 'cancelled' });
    expect(readStoredInvite()).toMatchObject({ code: 'next', redeemed: [], review: true });
  });

  it('checks the relay again during the retry delay and cancels the second signature', async () => {
    vi.useFakeTimers();
    try {
      const bridge = fakeBridge({ myPubkey: owner, currentRelayUrl: RELAY }, { signEventTemplate });
      registerBridge(bridge);
      const publish = relayAnswers('timeout', null);
      const pending = redeemInvite(readStoredInvite()!, owner, 1500, async () => true);
      await vi.advanceTimersByTimeAsync(100);
      expect(publish).toHaveBeenCalledOnce();
      bridge.stores.currentRelayUrl.set('wss://other.example');
      await vi.advanceTimersByTimeAsync(1500);
      expect(await pending).toEqual({ status: 'cancelled' });
      expect(signEventTemplate).toHaveBeenCalledOnce();
      expect(publish).toHaveBeenCalledOnce();
    } finally { vi.useRealTimers(); }
  });

  it('discards a confirmed but expired link without retrying', async () => {
    const publish = relayAnswers('rejected', 'restricted: invite expired: too late');
    expect(await redeemInvite(readStoredInvite()!, owner, 0, async () => true)).toEqual({ status: 'dead', reason: 'expired' });
    expect(publish).toHaveBeenCalledOnce();
    expect(readStoredInvite()).toBeNull();
  });
});

describe('steerToInviteRelay (relay trust)', () => {
  const UNKNOWN = 'wss://relay.stranger.example';

  function deps(over: Partial<Parameters<typeof steerToInviteRelay>[1]> = {}) {
    const order: string[] = [];
    const confirm = vi.fn(async () => { order.push('confirm'); return true; });
    const enter = vi.fn(async (relay: string) => { order.push(`enter ${relay}`); });
    return { order, confirm, enter, value: { current: 'wss://lacrypta-relay.obelisk.ar', configured: ['wss://lacrypta-relay.obelisk.ar'], confirm, enter, ...over } };
  }

  it('switches silently to a built-in default relay', async () => {
    const d = deps();
    expect(await steerToInviteRelay(readStoredInvite(), d.value)).toBe('switched');
    expect(d.confirm).not.toHaveBeenCalled();
    expect(d.enter).toHaveBeenCalledWith(RELAY);
  });

  it('switches silently to a relay already in the person\'s list', async () => {
    storeInvite('code-2', 'relay.mine.example');
    const d = deps({ configured: ['wss://relay.mine.example/'] });
    expect(await steerToInviteRelay(readStoredInvite(), d.value)).toBe('switched');
    expect(d.confirm).not.toHaveBeenCalled();
  });

  it('asks before an unknown relay, and nothing reaches it before the yes', async () => {
    storeInvite('code-3', UNKNOWN);
    const d = deps();
    expect(await steerToInviteRelay(readStoredInvite(), d.value)).toBe('switched');
    expect(d.confirm).toHaveBeenCalledWith('relay.stranger.example');
    expect(d.order).toEqual(['confirm', `enter ${UNKNOWN}`]);
  });

  it.each([true, false])('does not apply a late trust decision (%s) to the same code on a different relay', async accepted => {
    storeInvite('same-code', UNKNOWN, true);
    const d = deps({ confirm: async () => { storeInvite('same-code', RELAY, true); return accepted; } });
    expect(await steerToInviteRelay(readStoredInvite(), d.value)).toBe('none');
    expect(d.enter).not.toHaveBeenCalled();
    expect(readStoredInvite()).toEqual({ code: 'same-code', relay: RELAY, redeemed: [], review: true });
  });

  it('stays put when the person says no, and does not ask again for the same invite', async () => {
    storeInvite('code-4', UNKNOWN);
    const d = deps({ confirm: vi.fn(async () => false) });
    expect(await steerToInviteRelay(readStoredInvite(), d.value)).toBe('declined');
    expect(d.enter).not.toHaveBeenCalled();
    expect(readStoredInvite()?.steer).toBe('declined');
    // A reload: the stored invite says it was asked already.
    expect(await steerToInviteRelay(readStoredInvite(), d.value)).toBe('none');
    expect(d.value.confirm).toHaveBeenCalledOnce();
  });

  it('steers once per stored invite, even after it switched', async () => {
    const d = deps();
    await steerToInviteRelay(readStoredInvite(), d.value);
    expect(readStoredInvite()?.steer).toBe('offered');
    expect(await steerToInviteRelay(readStoredInvite(), d.value)).toBe('none');
    expect(d.enter).toHaveBeenCalledOnce();
    // Opening the link again is a new request.
    storeInvite('code-1', RELAY);
    expect(readStoredInvite()?.steer).toBeUndefined();
  });

  it('leaves alone an invite that already let a key in, or that is for the relay in view', async () => {
    const d = deps({ current: RELAY });
    expect(await steerToInviteRelay(readStoredInvite(), d.value)).toBe('none');
    markRedeemed('pk1');
    expect(await steerToInviteRelay(readStoredInvite(), deps().value)).toBe('none');
  });

  it('reports a switch that failed', async () => {
    const d = deps({ enter: vi.fn(async () => { throw new Error('unreachable'); }) });
    expect(await steerToInviteRelay(readStoredInvite(), d.value)).toBe('failed');
  });
});

describe('enterInviteRelay', () => {
  it('adds the invite relay to the rail and switches to it, even when it is already there', async () => {
    const addRelay = vi.fn().mockRejectedValueOnce(new Error('relay already added')).mockResolvedValue(undefined);
    const switchRelay = vi.fn().mockResolvedValue(undefined);
    registerBridge({ addRelay, switchRelay } as unknown as BridgeImpl);
    await enterInviteRelay('wss://relay.wearebitcoin.org');
    await enterInviteRelay('wss://relay.wearebitcoin.org');
    expect(addRelay).toHaveBeenCalledWith('wss://relay.wearebitcoin.org');
    expect(switchRelay).toHaveBeenCalledTimes(2);
  });

  it('does not switch when the relay cannot be added', async () => {
    const switchRelay = vi.fn();
    registerBridge({ addRelay: vi.fn().mockRejectedValue(new Error('invalid relay URL')), switchRelay } as unknown as BridgeImpl);
    await expect(enterInviteRelay('wss://bad')).rejects.toThrow('invalid');
    expect(switchRelay).not.toHaveBeenCalled();
  });
});

