import { clearConversationDrafts } from '@/store/chat/composer-drafts';
vi.mock('@/hooks/session/useSession', async () => {
  const { sessionMock } = await import('@tests/support/mocks/session');
  return sessionMock({
    useMyPubkey: () => ME,
  });
});
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { LocaleProvider } from '@tests/support/intl';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRef } from 'react';
import type { JsGroup, JsMessage, RelayAccessState } from '@/services/nostr-bridge';
import { fakeBridge } from '@tests/support/fake-bridge';
import { groupFixture, userMetadataFixture } from '@tests/support/mocks/nostr-bridge';

const sendMessage = vi.fn();
const joinGroup = vi.fn();
let members: string[] = [];
let admins: string[] = [];
let relayAccess: RelayAccessState = 'ok';
const ME = 'b'.repeat(64);
const ALICE = 'a'.repeat(64);

// A bridge impl whose metadata store knows Alice, so the mention picker has
// a name to match against (it reads names from the raw store, not a hook).
const METADATA = { [ALICE]: userMetadataFixture({ pubkey: ALICE, displayName: 'Alice', name: 'alice' }) };
const bridgeImpl = fakeBridge({ myPubkey: ME, userMetadata: METADATA, membersByGroup: { g: [ALICE] } });

vi.mock('@/services/nostr-bridge', async () => {
  const { bridgeMock } = await import('@tests/support/mocks/nostr-bridge');
  return bridgeMock({
    getBridge: () => Promise.resolve(bridgeImpl),
    getBridgeImpl: () => bridgeImpl,
    nostrActions: {
      sendMessage: (...a: unknown[]) => sendMessage(...a),
      joinGroup: (...a: unknown[]) => joinGroup(...a),
    },

    useCurrentRelayUrl: () => 'wss://relay.example',
    useRelayAccess: () => relayAccess,
    useAdmins: () => admins,
    useMembers: () => members,
    useGroups: () => [groupFixture({ id: 'g' })],
    useRelayPeople: () => [{ pubkey: ALICE, displayName: 'Alice', role: 'member' }],
    useMembersByGroup: () => ({ g: [ALICE] }),
    useAdminsByGroup: () => ({}),
    useGroupCreators: () => ({}),
  });
});

const uploadToBlossom = vi.fn();
vi.mock('@/services/media/blossom', () => ({ uploadToBlossom: (...a: unknown[]) => uploadToBlossom(...a) }));
vi.mock('@/hooks/relay/operator/useBotCommands', () => ({ useBotCommands: () => [] }));

import { useChannelComposer } from '@/hooks/chat/composer/useChannelComposer';
import { useMessageZapStore } from '@/store/chat/message-zap';
import { useChatStore } from '@/store/chat';

const GROUP: JsGroup = {
  id: 'g', name: 'general', about: null, picture: null, banner: null,
  isPublic: true, isHidden: false, isRestricted: false, isOpen: true,
  parent: null, kind: 'text', forumTags: [], topics: [],
};
const MSG: JsMessage = {
  id: 'm1', pubkey: ALICE, content: 'hi', createdAt: 1_700_000_000, kind: 9, replyToId: null, mentions: [],
} as JsMessage;

/** The hook words its errors through next-intl, so it needs a provider. */
const wrapper = ({ children }: { children: ReactNode }) => <LocaleProvider initialLocale="en">{children}</LocaleProvider>;

function mount(overrides: Partial<Parameters<typeof useChannelComposer>[0]> = {}) {
  const inputRef = createRef<HTMLTextAreaElement>();
  const setReplyingTo = vi.fn();
  const onOpenNewGame = vi.fn();
  const hook = renderHook(() => useChannelComposer({
    groupId: 'g',
    group: GROUP,
    messages: [MSG],
    replyingTo: null,
    setReplyingTo,
    inputRef,
    onOpenNewGame,
    ...overrides,
  }), { wrapper });
  return { ...hook, setReplyingTo, onOpenNewGame };
}

beforeEach(() => {
  clearConversationDrafts();
  members = [ME];
  admins = [];
  relayAccess = 'ok';
  sendMessage.mockResolvedValue(undefined);
  joinGroup.mockResolvedValue(undefined);
  uploadToBlossom.mockResolvedValue('https://blossom/x.png');
  useChatStore.setState({ serverEmojis: { party: 'https://cdn/party.webp' } });
  useMessageZapStore.setState({ target: null });
});
afterEach(() => vi.clearAllMocks());

describe('useChannelComposer: send', () => {
  it('resolves @Name mentions to nostr: tokens and carries emoji tags', async () => {
    const { result, setReplyingTo } = mount();
    // Let the metadata subscription (behind getBridge()) deliver Alice.
    await act(async () => { await Promise.resolve(); });
    act(() => result.current.onInput('@al', 3));
    expect(result.current.mentionQuery).toBe('al');
    expect(result.current.filteredMembers.map((m) => m.pubkey)).toEqual([ALICE]);
    act(() => result.current.applyMention(result.current.filteredMembers[0]));
    expect(result.current.mentionQuery).toBeNull();
    act(() => result.current.onInput(`${result.current.draft}:party:`, result.current.draft.length + 7));
    await act(() => result.current.send());
    expect(sendMessage).toHaveBeenCalledTimes(1);
    const [groupId, wire, reply, tags] = sendMessage.mock.calls[0] as [string, string, unknown, string[][]];
    expect(groupId).toBe('g');
    expect(wire).toMatch(/^nostr:npub1/);
    expect(wire).not.toContain('@');
    expect(reply).toBeNull();
    expect(tags).toContainEqual(['emoji', 'party', 'https://cdn/party.webp']);
    expect(result.current.draft).toBe('');
    expect(setReplyingTo).toHaveBeenCalledWith(null);
  });

  it('/zap opens the zap modal without publishing anything', async () => {
    const { result } = mount();
    act(() => result.current.onInput('/zap 21', 7));
    await act(() => result.current.send());
    expect(sendMessage).not.toHaveBeenCalled();
    const target = useMessageZapStore.getState().target;
    expect(target).not.toBeNull();
    expect(target?.recipientPubkey).toBe(ALICE);
    expect(result.current.draft).toBe('');
  });

  it('prefills a fully specified /zap for review, without publishing or paying', async () => {
    const { result } = mount();
    const command = '/zap @alice 210 gracias por la ayuda';
    act(() => result.current.onInput(command, command.length));
    await act(() => result.current.send());
    expect(useMessageZapStore.getState().target).toMatchObject({ recipientPubkey: ALICE, groupId: 'g', messageId: 'm1',
      defaultAmountSats: 210, defaultComment: 'gracias por la ayuda' });
    expect(sendMessage).not.toHaveBeenCalled();
    expect(result.current.draft).toBe('');
  });

  it('/zap with no target shows the parser error in the composer', async () => {
    const { result } = mount({ messages: [] });
    act(() => result.current.onInput('/zap', 4));
    await act(() => result.current.send());
    expect(sendMessage).not.toHaveBeenCalled();
    expect(result.current.sendError).toBeTruthy();
    expect(result.current.draft).toBe('/zap');
  });

  it('/play opens the game picker', async () => {
    const { result, onOpenNewGame } = mount();
    act(() => result.current.onInput('/play', 5));
    await act(() => result.current.send());
    expect(onOpenNewGame).toHaveBeenCalledTimes(1);
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it('awaits the NIP-29 join before the first message on an open group', async () => {
    members = [];
    const { result } = mount();
    act(() => result.current.onInput('hello', 5));
    await act(() => result.current.send());
    expect(joinGroup).toHaveBeenCalledWith('g');
    expect(joinGroup.mock.invocationCallOrder[0]).toBeLessThan(sendMessage.mock.invocationCallOrder[0]);
    expect(sendMessage).toHaveBeenCalledWith('g', 'hello', null, []);
  });

  it('keeps the draft and shows the error when the join is rejected', async () => {
    members = [];
    joinGroup.mockRejectedValueOnce(new Error('user rejected'));
    const { result } = mount();
    act(() => result.current.onInput('hello', 5));
    await act(() => result.current.send());
    expect(sendMessage).not.toHaveBeenCalled();
    expect(result.current.sendError).toBe('Could not join this channel');
    expect(result.current.draft).toBe('hello');
  });

  it('does not join when already a member, an admin, or when the relay has not granted access', async () => {
    const { result } = mount();
    act(() => result.current.onInput('hello', 5));
    await act(() => result.current.send());
    expect(joinGroup).not.toHaveBeenCalled();

    members = [];
    admins = [ME];
    const asAdmin = mount();
    act(() => asAdmin.result.current.onInput('hello', 5));
    await act(() => asAdmin.result.current.send());
    expect(joinGroup).not.toHaveBeenCalled();

    admins = [];
    // Not yet authenticated; 'pending' (the old value here) is not a state the bridge can emit.
    relayAccess = 'authenticating';
    const gated = mount();
    act(() => gated.result.current.onInput('hello', 5));
    await act(() => gated.result.current.send());
    expect(joinGroup).not.toHaveBeenCalled();
  });
});

describe('useChannelComposer: channel change', () => {
  it('aborts a pending upload even if the reader immediately returns to the original channel', async () => {
    let finish!: (url: string) => void;
    uploadToBlossom.mockReturnValueOnce(new Promise<string>(resolve => { finish = resolve; }));
    const inputRef = createRef<HTMLTextAreaElement>();
    const { result, rerender } = renderHook((groupId: string) => useChannelComposer({
      groupId, group: GROUP, messages: [], replyingTo: null, setReplyingTo: vi.fn(), inputRef, onOpenNewGame: vi.fn(),
    }), { initialProps: 'a', wrapper });
    act(() => result.current.onInput('draft', 5));
    let pending!: Promise<void>;
    act(() => { pending = result.current.onPickFiles([new File(['x'], 'a.png', { type: 'image/png' })]); });
    await vi.waitFor(() => expect(uploadToBlossom).toHaveBeenCalledOnce());
    const { signal } = uploadToBlossom.mock.calls[0][2];
    rerender('b');
    expect(signal.aborted).toBe(true);
    expect(result.current.draft).toBe('');
    rerender('a');
    await act(async () => { finish('https://example.org/old.png'); await pending; });
    expect(result.current.draft).toBe('draft');
    expect(result.current.uploading).toBe(false);
  });

  it('drops the open @-picker and the last send error in the render that switches channel', async () => {
    const inputRef = createRef<HTMLTextAreaElement>();
    const { result, rerender } = renderHook(
      ({ groupId }: { groupId: string }) => useChannelComposer({
        groupId, group: GROUP, messages: [MSG], replyingTo: null,
        setReplyingTo: vi.fn(), inputRef, onOpenNewGame: vi.fn(),
      }),
      { initialProps: { groupId: 'g' }, wrapper },
    );
    await act(async () => { await Promise.resolve(); });
    uploadToBlossom.mockRejectedValueOnce(new Error('offline'));
    await act(() => result.current.onPickFiles([new File(['x'], 'a.png', { type: 'image/png' })]));
    expect(result.current.sendError).toBe('Upload failed');
    act(() => result.current.onInput('@al', 3));
    expect(result.current.mentionQuery).toBe('al');

    rerender({ groupId: 'g2' });
    expect(result.current.mentionQuery).toBeNull();
    expect(result.current.sendError).toBeNull();
  });
});

describe('useChannelComposer: attachments', () => {
  it('appends uploaded URLs on their own lines, capped at four', async () => {
    uploadToBlossom.mockImplementation(async (f: File) => `https://blossom/${f.name}`);
    const { result } = mount();
    act(() => result.current.onInput('look', 4));
    const files = ['a', 'b', 'c', 'd', 'e'].map((n) => new File(['x'], `${n}.png`, { type: 'image/png' }));
    await act(() => result.current.onPickFiles(files));
    expect(uploadToBlossom).toHaveBeenCalledTimes(4);
    expect(result.current.draft).toBe('look\nhttps://blossom/a.png\nhttps://blossom/b.png\nhttps://blossom/c.png\nhttps://blossom/d.png');
    expect(result.current.pendingImageUrls).toHaveLength(4);
    act(() => result.current.removeAttachmentUrl('https://blossom/b.png'));
    expect(result.current.draft).not.toContain('b.png');
  });

  it('surfaces an upload failure in sendError instead of swallowing it', async () => {
    // The phone composer used to console.warn here, so the user tapped
    // attach and nothing happened.
    uploadToBlossom.mockRejectedValueOnce(new Error('blossom 413'));
    const { result } = mount();
    await act(() => result.current.onPickFiles([new File(['x'], 'a.png', { type: 'image/png' })]));
    expect(result.current.sendError).toBe('Upload failed');
    expect(result.current.uploading).toBe(false);
    expect(result.current.draft).toBe('');
  });

  it('a voice note replaces the draft and is tagged on send', async () => {
    uploadToBlossom.mockResolvedValueOnce('https://blossom/note.webm');
    const { result } = mount();
    await act(() => result.current.onVoiceRecorded(new File(['x'], 'n.webm', { type: 'audio/webm' }), 7));
    expect(result.current.draft).toBe('https://blossom/note.webm');
    expect(result.current.draftVoiceNote).toEqual({ url: 'https://blossom/note.webm', durationSeconds: 7 });
    await act(() => result.current.send());
    const tags = sendMessage.mock.calls[0][3] as string[][];
    expect(tags.some((t) => t[0] === 'voice' || t.includes('https://blossom/note.webm'))).toBe(true);
  });

  it('a voice upload failure is reported too', async () => {
    uploadToBlossom.mockRejectedValueOnce(new Error('offline'));
    const { result } = mount();
    await act(() => result.current.onVoiceRecorded(new File(['x'], 'n.webm', { type: 'audio/webm' }), 3));
    expect(result.current.sendError).toBe('Upload failed');
    expect(result.current.draftVoiceNote).toBeNull();
  });
});

/** A keydown on a textarea holding `value` with the caret (or selection) at `start`..`end`. */
function enterKey(value: string, start: number, end = start, over: Record<string, unknown> = {}) {
  const preventDefault = vi.fn();
  const event = {
    key: 'Enter', shiftKey: false, ctrlKey: false, metaKey: false, altKey: false,
    nativeEvent: { isComposing: false },
    currentTarget: { selectionStart: start, selectionEnd: end, value },
    preventDefault,
    ...over,
  };
  return { event: event as never, preventDefault };
}

describe('useChannelComposer: Enter and line breaks', () => {
  it('plain Enter sends the draft', async () => {
    const { result } = mount();
    act(() => result.current.onInput('hello', 5));
    const { event, preventDefault } = enterKey('hello', 5);
    await act(async () => { result.current.onKeyDown(event); await Promise.resolve(); });
    expect(preventDefault).toHaveBeenCalled();
    expect(sendMessage).toHaveBeenCalled();
    expect(sendMessage.mock.calls[0][1]).toBe('hello');
  });

  it('Ctrl+Enter inserts a line break at the caret and does not send', () => {
    const { result } = mount();
    act(() => result.current.onInput('helloworld', 5));
    const { event, preventDefault } = enterKey('helloworld', 5, 5, { ctrlKey: true });
    act(() => result.current.onKeyDown(event));
    expect(preventDefault).toHaveBeenCalled();
    expect(result.current.draft).toBe('hello\nworld');
    expect(result.current.caret).toBe(6);
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it('Shift+Enter is left to the textarea: no send, no preventDefault', () => {
    const { result } = mount();
    act(() => result.current.onInput('hello', 5));
    const { event, preventDefault } = enterKey('hello', 5, 5, { shiftKey: true });
    act(() => result.current.onKeyDown(event));
    expect(preventDefault).not.toHaveBeenCalled();
    expect(result.current.draft).toBe('hello');
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it('Enter confirming an IME candidate does not send', () => {
    const { result } = mount();
    act(() => result.current.onInput('nihao', 5));
    const { event, preventDefault } = enterKey('nihao', 5, 5, { nativeEvent: { isComposing: true } });
    act(() => result.current.onKeyDown(event));
    expect(preventDefault).not.toHaveBeenCalled();
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it('sends a multi-line draft with its line breaks intact', async () => {
    const { result } = mount();
    act(() => result.current.onInput('line one\nline two', 17));
    const { event } = enterKey('line one\nline two', 17);
    await act(async () => { result.current.onKeyDown(event); await Promise.resolve(); });
    expect(sendMessage.mock.calls[0][1]).toBe('line one\nline two');
  });
});

describe('useChannelComposer: pickers', () => {
  it('slash detection opens the command picker and Escape closes it', () => {
    const { result } = mount();
    act(() => result.current.onInput('/za', 3));
    expect(result.current.slashQuery).toBe('za');
    expect(result.current.slashResults.map((c) => c.name)).toContain('zap');
    act(() => result.current.onKeyDown({ key: 'Escape', preventDefault() {} } as never));
    expect(result.current.slashQuery).toBeNull();
  });

  it('a sticker replaces the draft and is dropped again on typing', () => {
    const { result } = mount();
    act(() => result.current.onPickMedia(':cat:', { name: 'cat', url: 'https://cdn/cat.webp' }, 'sticker'));
    expect(result.current.draft).toBe(':cat:');
    expect(result.current.pickerEmojis).toMatchObject({ cat: 'https://cdn/cat.webp', party: 'https://cdn/party.webp' });
    act(() => result.current.onInput(':cat: hi', 8));
    expect(result.current.draft).toBe(':cat: hi');
  });
});

describe('conversation draft lifetime', () => {
  it('restores text and mention metadata after remount without sharing channels', async () => {
    const first = mount();
    act(() => {
      first.result.current.onInput('@al', 3);
      first.result.current.applyMention({ pubkey: ALICE, displayName: 'Alice' });
    });
    const text = first.result.current.draft;
    first.unmount();
    const other = mount({ groupId: 'other' });
    expect(other.result.current.draft).toBe('');
    other.unmount();
    const restored = mount();
    expect(restored.result.current.draft).toBe(text);
    await act(async () => restored.result.current.send());
    expect(sendMessage.mock.calls.at(-1)?.[1]).toContain('nostr:npub');
  });

  it('keeps edits made while the join signature is pending', async () => {
    members = [];
    let resolveJoin!: () => void;
    joinGroup.mockReturnValueOnce(new Promise<void>((resolve) => { resolveJoin = resolve; }));
    const { result } = mount();
    act(() => result.current.onInput('original', 8));
    let sending!: Promise<void>;
    act(() => { sending = result.current.send(); });
    act(() => result.current.onInput('new draft', 9));
    await act(async () => { resolveJoin(); await sending; });
    expect(result.current.draft).toBe('new draft');
    expect(sendMessage).toHaveBeenCalledWith('g', 'original', null, expect.any(Array));
  });

  it('retires a pending signature when the originating pane unmounts', async () => {
    members = [];
    let resolveJoin!: () => void;
    joinGroup.mockReturnValueOnce(new Promise<void>((resolve) => { resolveJoin = resolve; }));
    const hook = mount();
    act(() => hook.result.current.onInput('original', 8));
    let sending!: Promise<void>;
    act(() => { sending = hook.result.current.send(); });
    hook.unmount();
    await act(async () => { resolveJoin(); await sending; });
    expect(sendMessage).not.toHaveBeenCalled();
    expect(mount().result.current.draft).toBe('original');
  });
});
