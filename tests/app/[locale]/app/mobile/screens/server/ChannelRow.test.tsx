import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, screen } from '@testing-library/react';
import { fakeBridge } from '@tests/support/fake-bridge';
import { renderWithBridge } from '@tests/support/render-with-bridge';
import { BRIDGE_MOCK_PUBKEY, BRIDGE_MOCK_RELAY } from '@tests/support/mocks/nostr-bridge';
import { channelPrefKey, useChannelPrefsStore } from '@/store/chat/channel-prefs';
import { MUTED_FOREVER } from '@/constants/chat/channel-prefs';
import { ChannelRow } from '@/app/[locale]/app/mobile/screens/server/ChannelRow';
import { group } from '@tests/app/[locale]/app/mobile/mobile-fixtures';

vi.mock('@/hooks/relay/info/useRelayInfo', () => ({ useRelayInfo: () => ({ info: { pubkey: 'relay', publicEditors: [] } }) }));

const mount = (ui: React.ReactElement, seed: Parameters<typeof fakeBridge>[0] = {}) => renderWithBridge(ui, fakeBridge(seed));

beforeEach(() => useChannelPrefsStore.setState({ prefs: {} }));
afterEach(() => vi.useRealTimers());

describe('ChannelRow (phone)', () => {
  it('renders a text channel with a hash, its name and opens on tap', () => {
    const onClick = vi.fn();
    mount(<ChannelRow group={group({ id: 'g1', name: 'general' })} live={false} onClick={onClick} />);
    const row = screen.getByText('general').closest('button')!;
    expect(row).toHaveClass('ch-row');
    expect(row).not.toHaveClass('active', 'ch-thread');
    expect(row.querySelector('.ch-icon')?.textContent).toBe('#');
    fireEvent.click(row);
    expect(onClick).toHaveBeenCalled();
  });

  it('marks the active row and an indented thread', () => {
    mount(<ChannelRow group={group({ id: 'g1', name: 'general' })} live={false} active indent onClick={vi.fn()} />);
    expect(screen.getByText('general').closest('button')).toHaveClass('ch-row', 'active', 'ch-thread');
  });

  it('offers copy on a live voice channel and keeps editing permission gated', () => {
    mount(<ChannelRow group={group({ id: 'v1', name: 'Lounge', kind: 'voice' })} live onClick={vi.fn()} />);
    fireEvent.contextMenu(screen.getByTestId('channel-row-menu-v1'));
    expect(screen.getByTestId('channel-menu-copy-link')).toBeInTheDocument();
    expect(screen.queryByTestId('channel-menu-settings')).toBeNull();
    expect(document.querySelector('.voice-live-dot')).not.toBeNull();
    expect(screen.getByText('Lounge').closest('button')).toHaveClass('voice');
  });

  it('opens dedicated voice settings directly from the first tap after a hold', () => {
    vi.useFakeTimers();
    const open = vi.fn();
    const stage = group({ id: 'v', name: 'Stage', kind: 'voice-sfu' });
    mount(<ChannelRow group={stage} live={false} onClick={open} />, { groups: [stage], adminsByGroup: { v: [BRIDGE_MOCK_PUBKEY] } });
    fireEvent.touchStart(screen.getByTestId('channel-row-menu-v'));
    act(() => { vi.advanceTimersByTime(500); });
    expect(fireEvent.touchEnd(screen.getByTestId('channel-row-menu-v'), { cancelable: true })).toBe(false);
    fireEvent.click(screen.getByTestId('channel-menu-settings'));
    expect(screen.getByText('Channel settings · #Stage')).toBeInTheDocument();
    expect(open).not.toHaveBeenCalled();
  });

  it('fades a muted channel and marks it', () => {
    useChannelPrefsStore.setState({ prefs: { [channelPrefKey(BRIDGE_MOCK_RELAY, 'g1')]: { mutedUntil: MUTED_FOREVER } } });
    mount(<ChannelRow group={group({ id: 'g1', name: 'general' })} live={false} onClick={vi.fn()} />);
    const row = screen.getByText('general').closest('button')!;
    expect(row.style.opacity).toBe('0.55');
    expect(row.textContent).toContain('🔕');
  });

  it('withdraws delegated editing when the active relay revokes it', () => {
    const board = group({ id: 'b', name: 'News', kind: 'forum' });
    const bridge = fakeBridge({ groups: [board], moderationByGroup: {
      b: { author: 'relay', editors: [BRIDGE_MOCK_PUBKEY], banned: [] },
    } });
    renderWithBridge(<ChannelRow group={board} live={false} onClick={vi.fn()} />, bridge);
    fireEvent.contextMenu(screen.getByTestId('channel-row-menu-b'));
    fireEvent.click(screen.getByTestId('channel-menu-settings'));
    expect(screen.getByText('Channel settings · #News')).toBeInTheDocument();
    expect(screen.queryByText('Channel type')).toBeNull();
    act(() => bridge.stores.moderationByGroup.set({}));
    expect(screen.queryByText('Channel settings · #News')).toBeNull();
    expect(screen.queryByTestId('channel-menu-settings')).toBeNull();
    expect(screen.getByTestId('channel-menu-copy-link')).toBeInTheDocument();
  });

  it('closes a menu on a relay change even if the channel id is reused', () => {
    const bridge = fakeBridge();
    renderWithBridge(<ChannelRow group={group({ id: 'g' })} live={false} onClick={vi.fn()} />, bridge);
    fireEvent.contextMenu(screen.getByTestId('channel-row-menu-g'));
    act(() => bridge.stores.currentRelayUrl.set('wss://other.example'));
    expect(screen.queryByTestId('channel-action-sheet')).toBeNull();
    act(() => bridge.stores.currentRelayUrl.set(BRIDGE_MOCK_RELAY));
    expect(screen.queryByTestId('channel-action-sheet')).toBeNull();
  });

  it('opens the channel menu on a long press and swallows the tap that ends it', () => {
    vi.useFakeTimers();
    const onClick = vi.fn();
    mount(<ChannelRow group={group({ id: 'g1', name: 'general' })} live={false} onClick={onClick} />);
    const wrap = screen.getByTestId('channel-row-menu-g1');
    fireEvent.touchStart(wrap);
    act(() => { vi.advanceTimersByTime(500); });
    expect(screen.getByTestId('channel-action-sheet')).toHaveTextContent('# general');
    fireEvent.click(screen.getByText('general'));
    expect(onClick).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('general'));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('does not open the menu when the touch ends early', () => {
    vi.useFakeTimers();
    mount(<ChannelRow group={group({ id: 'g1', name: 'general' })} live={false} onClick={vi.fn()} />);
    const wrap = screen.getByTestId('channel-row-menu-g1');
    fireEvent.touchStart(wrap);
    expect(fireEvent.touchEnd(wrap, { cancelable: true })).toBe(true);
    act(() => { vi.advanceTimersByTime(600); });
    expect(screen.queryByTestId('channel-action-sheet')).toBeNull();
  });

  it('opens the menu on right-click and closes it', () => {
    mount(<ChannelRow group={group({ id: 'g1' })} live={false} onClick={vi.fn()} />);
    fireEvent.contextMenu(screen.getByTestId('channel-row-menu-g1'));
    expect(screen.getByTestId('channel-action-sheet')).toHaveTextContent('# g1');
    expect(screen.getByTestId('channel-menu-mark-read')).toBeDisabled();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByTestId('channel-action-sheet')).toBeNull();
  });

  it('splits an expandable forum into the row and a triangle expand control', () => {
    const onToggle = vi.fn();
    const onClick = vi.fn();
    mount(<ChannelRow group={group({ id: 'f1', name: 'Board', kind: 'forum' })} live={false} onClick={onClick} expandable expanded onToggleExpand={onToggle} />);
    const expand = screen.getByRole('button', { name: 'Show recent subchannels' });
    expect(expand).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(expand);
    expect(onToggle).toHaveBeenCalled();
    fireEvent.click(document.querySelector('.ch-row-body')!);
    expect(onClick).toHaveBeenCalled();
    expect(expand.closest('.ch-row-split')).not.toBeNull();
  });

  it('keeps a forum without threads as one button without an expand control', () => {
    mount(<ChannelRow group={group({ id: 'f1', name: 'Board', kind: 'forum' })} live={false} onClick={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Board' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Show all subchannels' })).toBeNull();
  });
});
