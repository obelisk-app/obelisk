import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useMessageZaps } from '@/hooks/chat/zaps/useMessageZaps';
import { fakeBridge } from '@tests/support/fake-bridge';
import { bridgeWrapper } from '@tests/support/render-with-bridge';
import { ZAP_INVOICE as invoice } from '@tests/support/zap-invoice';
import { finalizeEvent, generateSecretKey, getPublicKey, type Event } from 'nostr-tools/pure';

const recipient = 'c'.repeat(64);
const sk = generateSecretKey();
const sender = getPublicKey(sk);
function event(id: string, kind = 7): Event {
  return { id, kind, pubkey: sender, content: '⚡', created_at: 1, sig: '',
    tags: [['e', 'm'], ['p', recipient], ['amount', '21000', 'msat'], ['bolt11', invoice]] };
}

describe('useMessageZaps', () => {
  it('uses the bridge active-relay subscription and counts a payment only once', () => {
    let receive: (event: Event) => void = () => {};
    const release = vi.fn();
    const subscribe = vi.fn((_filter, callback) => { receive = callback; return release; });
    const bridge = fakeBridge({ currentRelayUrl: 'wss://active.example' }, { subscribeFilterWatched: subscribe });
    const hook = renderHook((group: string) => useMessageZaps([{ id: 'm', pubkey: recipient }], group), { wrapper: bridgeWrapper(bridge), initialProps: 'general' });
    expect(subscribe).toHaveBeenCalledWith({ kinds: [7, 9735], '#e': ['m'] }, expect.any(Function));
    const receipt = event('receipt', 9735);
    const request = (id: string, extra: string[][] = []) => JSON.stringify(finalizeEvent({ kind: 9734, content: '', created_at: 1,
      tags: [['p', recipient], ['e', id], ['amount', '21000'], ...extra] }, sk));
    act(() => {
      receive({ ...event('other'), tags: [['e','m'], ['p',sender], ['sats','21']] });
      receive({ ...event('foreign'), tags: [...receipt.tags, ['h','wrong']] });
      receive({ ...receipt, tags: [...receipt.tags, ['description',request('other')]] });
      receive({ ...receipt, tags: [...receipt.tags, ['description',request('m', [['h', 'wrong']])]] });
      receive({ ...receipt, tags: [...receipt.tags, ['description',request('m', [['e', 'other']])]] });
      receive({ ...receipt, tags: [...receipt.tags, ['description',request('m')], ['description',request('other')]] });
      receive({ ...receipt, tags: [...receipt.tags, ['description',request('m').replace('"content":""', '"content":"forged"')]] });
      receive({ ...receipt, tags: [...receipt.tags.slice(0, 3), ['bolt11','lnbc210n'], ['description',request('m')]] });
      receive({ ...receipt, tags: [...receipt.tags.slice(0, 3), ['bolt11','lnbc220n1test'], ['description',request('m')]] });
      for (const tags of [
        [['bolt11', 'lnbc210n1test']], [['bolt11', invoice.slice(0, -1) + 'a']],
        [['bolt11', invoice], ['amount', '22000']], [['sats', '21'], ['msat', '21000']],
        [['amount', '21000', 'unknown']], [['bolt11'], ['sats', '21']],
      ]) receive({ ...event('invalid'), tags: [...receipt.tags.slice(0, 2), ...tags] });
    });
    expect(hook.result.current.size).toBe(0);
    act(() => {
      receive(event('marker'));
      receive(event('marker'));
    });
    expect(hook.result.current.get('m')).toMatchObject({ totalSats: 21, count: 1, announcedSats: 21 });
    act(() => {
      receipt.tags[3][1] = invoice.toUpperCase();
      receipt.tags.push(['description', request('m')]);
      receive(receipt);
      receive(event('marker'));
    });
    expect(hook.result.current.get('m')).toMatchObject({ totalSats: 21, count: 1 });
    expect(hook.result.current.get('m')?.announcedSats).toBeUndefined();
    act(() => receive({ ...event('plain'), tags: [['e', 'm'], ['p', recipient]] }));
    expect(hook.result.current.get('m')?.totalSats).toBe(21);
    const stale = receive;
    hook.rerender('other');
    act(() => stale(event('stale')));
    expect(hook.result.current.size).toBe(0);
    act(() => receive(event('fresh')));
    expect(hook.result.current.get('m')?.announcedSats).toBe(21);
    act(() => bridge.stores.currentRelayUrl.set('wss://other.test'));
    expect(hook.result.current.size).toBe(0);
    hook.unmount();
    expect(release).toHaveBeenCalled();
  });
});
