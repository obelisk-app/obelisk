import { clearChannelScrollPositions, getChannelScrollPosition } from '@/utils/chat/timeline/channel-scroll-position';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import { useCallback, useState } from 'react';
import { useChannelViewport } from '@/hooks/shell/panes/channel/useChannelViewport';
import { usePhoneChannelViewport } from '@/hooks/shell/mobile/screens/channel/usePhoneChannel';
import { useChatStore } from '@/store/chat';
import { useToastStore } from '@/store/feedback/toast';
import { fakeBridge } from '@tests/support/fake-bridge';
import { bridgeWrapper } from '@tests/support/render-with-bridge';
import type { JsMessage } from '@/services/nostr-bridge';

const messages = [{ id: 'target', pubkey: 'author', content: 'mention', createdAt: 1 }] as JsMessage[];
function attachMetrics(node: HTMLDivElement | null, added = 0) {
  if (!node) return;
  Object.defineProperty(node, 'scrollHeight', { configurable: true, value: 2400 + added });
  Object.defineProperty(node, 'clientHeight', { configurable: true, value: 400 });
}
function Desktop({ rows = messages, mounted = true, lastGame }: { rows?: JsMessage[]; mounted?: boolean; lastGame?: string }) {
  const [pendingMessageId, setPending] = useState<string | null>('target');
  const consume = useCallback(() => setPending(null), []);
  const { scrollRef } = useChannelViewport({ groupId: 'room', relay: 'wss://relay.test', myPubkey: null, messages: rows, pendingMessageId, onConsumePendingMessageId: consume, lastGame });
  if (!mounted) return null;
  return <div ref={node => { attachMetrics(node, lastGame?.endsWith('result') ? 270 : 0); scrollRef.current = node; }}>
    {rows.map(row => <div key={row.id} data-testid={row.id} data-msg-id={row.id} />)}
    <button type="button" data-testid="older-reply" onClick={() => setPending('older')}>Older reply</button>
    <output>{pendingMessageId ?? 'consumed'}</output>
  </div>;
}
function Phone({ lastGame }: { lastGame?: string }) {
  const { messagesRef } = usePhoneChannelViewport({ groupId: 'room', relay: 'wss://relay.test', myPubkey: null, messages, lastGame });
  return <div ref={node => { attachMetrics(node, lastGame?.endsWith('result') ? 270 : 0); messagesRef.current = node; }}><div data-testid="target" data-msg-id="target" /></div>;
}
beforeEach(() => {
  useChatStore.getState().reset();
  useToastStore.getState().clearToasts();
  clearChannelScrollPositions();
  vi.stubGlobal('ResizeObserver', class {
    constructor(private callback: ResizeObserverCallback) {}
    observe() { queueMicrotask(() => this.callback([], this as unknown as ResizeObserver)); }
    unobserve() {}
    disconnect() {}
  });
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => setTimeout(() => callback(0), 0));
  vi.stubGlobal('cancelAnimationFrame', clearTimeout);
  window.history.replaceState({ nav: { screen: 'channel' }, custom: true }, '', '/app?c=room&m=target');
});
afterEach(() => { vi.unstubAllGlobals(); useChatStore.getState().reset(); });
it.each(['desktop', 'phone'])('follows a new result at the bottom of %s and leaves a reader upthread in place', async mode => {
  const Chat = mode === 'desktop' ? Desktop : Phone;
  const view = render(<Chat />, { wrapper: bridgeWrapper(fakeBridge()) });
  const list = screen.getByTestId('target').parentElement!;
  // The desktop fixture opens a jump to the first row. Wait until it has landed.
  if (mode === 'desktop') await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('consumed'));
  else await waitFor(() => expect(list.scrollTop).toBeGreaterThan(0));
  act(() => { list.scrollTop = 330; list.dispatchEvent(new Event('scroll')); });
  await act(async () => view.rerender(<Chat lastGame="game:table:start" />));
  expect(list.scrollTop).toBe(330);
  act(() => { list.scrollTop = 1950; list.dispatchEvent(new Event('scroll')); });
  await act(async () => view.rerender(<Chat />));
  expect(list.scrollTop).toBe(1950);
  // Start and result arrive together, increasing scroll height by more than either near-bottom threshold.
  view.rerender(<Chat lastGame="game:table:result" />);
  await waitFor(() => expect(list.scrollTop).toBeGreaterThanOrEqual(2270));
});
it('fetches an older hit once on its channel and waits for the actual row before consuming', async () => {
  const ensureGroupMessage = vi.fn().mockResolvedValue(true);
  const view = render(<Desktop rows={[]} />, { wrapper: bridgeWrapper(fakeBridge({}, { ensureGroupMessage })) });
  await waitFor(() => expect(ensureGroupMessage).toHaveBeenCalledWith('room', 'target'));
  view.rerender(<Desktop rows={[{ ...messages[0], id: 'other' }]} />);
  expect(screen.getByRole('status')).toHaveTextContent('target');
  view.rerender(<Desktop />);
  expect(screen.getByTestId('target')).toHaveClass('ring-lc-green');
  expect(screen.getByRole('status')).toHaveTextContent('consumed');
  expect(ensureGroupMessage).toHaveBeenCalledTimes(1);
});

it('releases a missing jump and removes the stale deep link after an unsuccessful lookup', async () => {
  const ensureGroupMessage = vi.fn().mockResolvedValue(false);
  await act(async () => { render(<Desktop rows={[{ ...messages[0], id: 'other' }]} />, { wrapper: bridgeWrapper(fakeBridge({}, { ensureGroupMessage })) }); });
  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('consumed'));
  expect(window.location.search).not.toContain('m=');
  expect(ensureGroupMessage).toHaveBeenCalledTimes(1);
  expect(useToastStore.getState().toasts).toHaveLength(1);
  expect(getChannelScrollPosition('wss://relay.test::room')?.nearBottom).toBe(true);
});

it('waits for a lazy-mounted scroller without requesting an already loaded row', async () => {
  const ensureGroupMessage = vi.fn();
  const view = render(<Desktop mounted={false} />, { wrapper: bridgeWrapper(fakeBridge({}, { ensureGroupMessage })) });
  view.rerender(<Desktop />);
  await waitFor(() => expect(screen.getByTestId('target')).toHaveClass('ring-lc-green'));
  expect(ensureGroupMessage).not.toHaveBeenCalled();
});

it('preserves a phone reader’s position when an older quoted message is unavailable', async () => {
  const ensureGroupMessage = vi.fn().mockResolvedValue(false);
  render(<Phone />, { wrapper: bridgeWrapper(fakeBridge({}, { ensureGroupMessage })) });
  const list = screen.getByTestId('target').parentElement!;
  await waitFor(() => expect(list.scrollTop).toBeGreaterThan(0));
  await act(async () => {
    list.scrollTop = 350;
    list.dispatchEvent(new Event('scroll'));
    useChatStore.getState().requestJump('room', 'older');
  });
  await waitFor(() => expect(useChatStore.getState().pendingJump).toBeNull());
  expect(ensureGroupMessage).toHaveBeenCalledWith('room', 'older');
  expect(list.scrollTop).toBe(350);
  expect(useToastStore.getState().toasts).toHaveLength(1);
});

it('keeps the offset after a missing reply near the bottom and still follows new messages', async () => {
  const ensureGroupMessage = vi.fn().mockResolvedValue(false);
  const view = render(<Desktop />, { wrapper: bridgeWrapper(fakeBridge({}, { ensureGroupMessage })) });
  const list = screen.getByTestId('target').parentElement!;
  await act(async () => {
    list.scrollTop = 1950;
    list.dispatchEvent(new Event('scroll'));
    screen.getByTestId('older-reply').click();
  });
  expect(ensureGroupMessage).toHaveBeenCalledWith('room', 'older');
  expect(screen.getByRole('status')).toHaveTextContent('consumed');
  expect(list.scrollTop).toBe(1950);
  view.rerender(<Desktop rows={[{ ...messages[0], id: 'earlier', createdAt: 0 }, ...messages]} />);
  expect(list.scrollTop).toBe(1950);
  view.rerender(<Desktop rows={[...messages, { ...messages[0], id: 'new', createdAt: 2 }]} />);
  expect(list.scrollTop).toBeGreaterThanOrEqual(list.scrollHeight - list.clientHeight);
});

it('ignores a stale response after the reader leaves for another conversation', async () => {
  let finish!: (found: boolean) => void;
  const ensureGroupMessage = vi.fn(() => new Promise<boolean>(resolve => { finish = resolve; }));
  const view = render(<Desktop rows={[]} />, { wrapper: bridgeWrapper(fakeBridge({}, { ensureGroupMessage })) });
  view.unmount();
  window.history.replaceState({}, '', '/app?c=other&m=new');
  await act(async () => { finish(false); });
  expect(window.location.search).toBe('?c=other&m=new');
  expect(useToastStore.getState().toasts).toHaveLength(0);
});
it.each(['desktop', 'phone'])('scopes the %s flash to its own scroller and only consumes after scrolling', async mode => {
  const outside = document.createElement('div');
  outside.dataset.msgId = 'target';
  document.body.append(outside);
  const wrong = vi.spyOn(outside, 'scrollIntoView');
  useChatStore.getState().requestJump('room', 'target');
  render(mode === 'desktop' ? <Desktop /> : <Phone />, { wrapper: bridgeWrapper(fakeBridge()) });
  const target = screen.getByTestId('target');
  await waitFor(() => expect(target).toHaveClass('ring-1', 'ring-lc-green'));
  expect(wrong).not.toHaveBeenCalled();
  expect(target.parentElement?.scrollTop).toBe(0);
  expect(getChannelScrollPosition('wss://relay.test::room')?.nearBottom).toBe(false);
  if (mode === 'desktop') {
    expect(screen.getByText('consumed')).toBeInTheDocument();
    expect(window.location.search).not.toContain('m=');
    expect(window.history.state.custom).toBe(true);
  } else expect(useChatStore.getState().pendingJump).toBeNull();
  outside.remove();
});
