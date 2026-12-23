import { act, fireEvent } from '@testing-library/react';
import { it, expect, vi } from 'vitest';
import { ChannelMessageList } from '@/app/[locale]/app/panes/channel/ChannelMessageList';
import { fakeBridge } from '@tests/support/fake-bridge';
import { renderWithBridge } from '@tests/support/render-with-bridge';
import { messageFixture, userMetadataFixture } from '@tests/support/mocks/nostr-bridge';
import { preloadMarkdownBody } from '@/services/chat/message/markdown-body';

it('does not look up the roster or mount every toolbar for a busy timeline', async () => {
  await preloadMarkdownBody();
  const members = Array.from({ length: 200 }, (_, i) => (i + 1).toString(16).padStart(64, '0'));
  const userMetadata = Object.fromEntries(members.map((pubkey, i) => [pubkey, userMetadataFixture({ pubkey, displayName: `Test ${i}` })]));
  const messages = Array.from({ length: 100 }, (_, i) => messageFixture({
    id: String(i), pubkey: members[i % 12], createdAt: 1700000000 + i,
    content: i % 5 ? `hola mundo ${i}` : `hola **mundo** ${i}`,
  }));
  const ensureUserMetadata = vi.fn();
  const bridge = fakeBridge({ membersByGroup: { g: members }, userMetadata }, { ensureUserMetadata });
  const { container } = renderWithBridge(<ChannelMessageList groupId="g" group={null} messages={messages}
    messagesById={new Map()} reactions={{}} zapTotals={new Map()} isAdmin={false} onReply={() => {}} emptyStage="welcome" />, bridge);

  expect(container.querySelectorAll('strong')).toHaveLength(20);
  expect(ensureUserMetadata.mock.calls.length).toBeLessThanOrEqual(messages.length * 2);
  expect(ensureUserMetadata).not.toHaveBeenCalledWith(members[199]);
  expect(container.querySelectorAll('[role="toolbar"]')).toHaveLength(0);
  const mounted = container.querySelectorAll('*').length;
  expect(mounted).toBeLessThan(20 * messages.length);
  ensureUserMetadata.mockClear();
  for (const pk of members.slice(-5)) {
    act(() => bridge.stores.userMetadata.update(old => ({ ...old, [pk]: { ...old[pk], displayName: 'Changed' } })));
  }
  expect(ensureUserMetadata).not.toHaveBeenCalled();
  expect(container.querySelectorAll('*')).toHaveLength(mounted);
  fireEvent.mouseEnter(container.querySelector('[data-msg-id="3"]')!);
  expect(container.querySelectorAll('[role="toolbar"]')).toHaveLength(1);
});
