import { useChannelPrefsStore } from '@/store/chat/channel-prefs';
/**
 * The desktop sidebar: which channels sit at the root of the tree, the
 * loading and empty states, and the create form gated on relay access. The
 * operator data is stubbed (its own hooks are tested in `useSidebarData`).
 */
import { act, fireEvent, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBridge } from '@tests/support/fake-bridge';
import { renderWithBridge } from '@tests/support/render-with-bridge';
import { BRIDGE_MOCK_RELAY, groupFixture, messageFixture } from '@tests/support/mocks/nostr-bridge';
import type { ChannelLayout } from '@/services/relay/channel-layout';
import { EMPTY_LAYOUT } from '@/constants/relay/channel-layout';
import { EMPTY_BRANDING } from '@/constants/relay/relay-branding';
import { EMPTY_RELAY_EMOJI_SET } from '@/constants/relay/relay-emojis';
import { EMPTY_RELAY_ROLES } from '@/services/relay/relay-roles';
import { useVoiceStore } from '@/store/voice';
import type { JsGroup } from '@/services/nostr-bridge';

const operator = vi.hoisted(() => ({ layout: null as unknown }));
vi.mock('@/hooks/shell/panes/sidebar/useSidebarData', () => ({
  useSidebarOperatorData: () => ({
    operatorPubkey: null,
    isRelayOperator: false,
    layout: operator.layout,
    branding: EMPTY_BRANDING,
    emojiSet: EMPTY_RELAY_EMOJI_SET,
    relayRoles: EMPTY_RELAY_ROLES,
  }),
  useGroupWotDistances: () => ({}),
}));

import { Sidebar } from '@/app/[locale]/app/panes/sidebar/Sidebar';

vi.mock('@/hooks/relay/info/useRelayInfo', () => ({
  useRelayInfo: () => ({ info: { name: 'Test community', description: 'Relay details', icon: 'https://example.org/image' } }),
}));

it('shows relay details without branding and keeps a fallback when the icon fails', () => {
  mount();
  const header = screen.getByTestId('sidebar-header');
  expect(header.textContent).toContain('Test community');
  expect(header.textContent).toContain('Relay details');
  fireEvent.error(header.querySelector('img')!);
  expect(header.querySelector('img')).toBeNull();
  expect(screen.getByTestId('relay-horizon')).toBeTruthy();
});

const groups: JsGroup[] = [
  groupFixture({ id: 'g1', name: 'general' }),
  groupFixture({ id: 'f1', name: 'pubs', kind: 'forum' }),
  groupFixture({ id: 't1', name: 'a thread', parent: 'f1' }),
  groupFixture({ id: 'o1', name: 'orphan', parent: 'gone' }),
];

function mount(seed: Record<string, unknown> = {}) {
  const setView = vi.fn();
  renderWithBridge(
    <Sidebar relay={BRIDGE_MOCK_RELAY} conn="Connected" view={{ kind: 'group', groupId: 'g1' }} setView={setView} />,
    fakeBridge({
      groups,
      childrenByParent: { f1: ['t1'] },
      messagesByGroup: { t1: [messageFixture({ id: 'm', createdAt: 1 })] },
      ...seed,
    }),
  );
  return { setView };
}

beforeEach(() => {
  useChannelPrefsStore.getState().reset();
  operator.layout = EMPTY_LAYOUT;
  useVoiceStore.setState({ currentVoiceChannelId: null });
});

describe('Sidebar', () => {
  it('distinguishes both voice types, publications and text in the channel list', () => {
    mount({ groups: [...groups, groupFixture({ id: 'mesh', kind: 'voice' }), groupFixture({ id: 'sfu', kind: 'voice-sfu' })] });
    expect(screen.getByTestId('channel-row-g1').textContent).toContain('#');
    expect(screen.getByTestId('channel-row-f1')).toContainElement(screen.getByTestId('publication-glyph'));
    for (const id of ['mesh', 'sfu']) {
      expect(screen.getByTestId(`channel-row-${id}`).querySelector('[data-testid="voice-glyph"]')).not.toBeNull();
    }
  });

  it('keeps the main channels visible and reveals recent activity under its parent', () => {
    mount();
    expect(screen.getAllByTestId(/^channel-row-/).map((row) => row.dataset.testid))
      .toEqual(['channel-row-f1', 'channel-row-g1', 'channel-row-o1']);
    act(() => useChannelPrefsStore.getState().recordActivity(BRIDGE_MOCK_RELAY, 't1', Math.floor(Date.now() / 1000), true));
    expect(screen.getByTestId('channel-row-t1').closest('.lc-forum-threads')).not.toBeNull();
  });

  it('roots the tree at channels with no parent or a parent it does not know', () => {
    mount();
    fireEvent.click(screen.getByRole('button', { name: 'Show all subchannels' }));
    const rows = screen.getAllByTestId(/^channel-row-/).map((r) => r.dataset.testid);
    expect(rows).toEqual(['channel-row-f1', 'channel-row-t1', 'channel-row-g1', 'channel-row-o1']);
    expect(screen.getByTestId('channel-row-t1').closest('.lc-forum-threads')).not.toBeNull();
    expect(screen.getByTestId('channel-row-o1').closest('.lc-forum-threads')).toBeNull();
  });

  it('applies the operator layout to the root channels', () => {
    operator.layout = {
      ...EMPTY_LAYOUT,
      categories: [{ id: 'c1', name: 'Talk' }],
      channels: [{ id: 'o1', categoryId: 'c1' }],
    } as unknown as ChannelLayout;
    mount();
    expect(screen.getByRole('button', { name: /Talk/ }).textContent).toBe('Talk1');
    expect(screen.getByRole('button', { name: /Uncategorized/ }).textContent).toBe('Uncategorized2');
  });

  it('a click on a channel opens it', () => {
    const { setView } = mount();
    fireEvent.click(screen.getByText('orphan'));
    expect(setView).toHaveBeenCalledWith({ kind: 'group', groupId: 'o1' });
  });

  it('offers the create form, counting every channel', () => {
    mount();
    expect(screen.getByText('Channels · 4')).toBeInTheDocument();
  });

  it('shows the loading state until the channel list has arrived, then the empty one', () => {
    mount({ groups: [], groupMetadataEose: false });
    expect(screen.getByTestId('channels-loading')).toBeInTheDocument();
    expect(screen.queryByText('Channels · 0')).toBeNull();
  });

  it('says so when the relay has no channels', () => {
    mount({ groups: [], groupMetadataEose: true });
    expect(screen.getByTestId('channels-empty')).toBeInTheDocument();
    expect(screen.getByText('Channels · 0')).toBeInTheDocument();
    expect(screen.queryByTestId('channels-loading')).toBeNull();
  });

  it('without relay access: no create form and no empty-state copy, but cached channels still show', () => {
    mount({ relayAccess: {} });
    expect(screen.queryByText('Channels · 4')).toBeNull();
    expect(screen.getByTestId('channel-row-g1')).toBeInTheDocument();
  });

  it('pads the list by the floating user panel\'s measured clearance, in a call or not', () => {
    mount();
    expect(screen.getByTestId('channels-scroll').className)
      .toContain('md:pb-[calc(var(--floating-user-panel-clearance,7rem)+0.5rem)]');
  });

  it('draws no account pill or voice bar of its own: the floating user panel is the only one', () => {
    // A second, CSS-hidden copy (`md:hidden`, never visible in the desktop
    // shell) put two "Preferences" buttons in the accessibility tree.
    mount();
    expect(screen.queryByTestId('user-settings-button')).toBeNull();
    expect(screen.queryByTestId('sidebar-profile-button')).toBeNull();
    expect(screen.queryByTestId('voice-status-bar')).toBeNull();
  });
});
