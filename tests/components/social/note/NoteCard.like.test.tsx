import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Event as NostrEvent } from 'nostr-tools';
import { finalizeEvent } from 'nostr-tools/pure';
import { fakeBridge } from '@tests/support/fake-bridge';
import { renderWithBridge } from '@tests/support/render-with-bridge';
import NoteCard from '@/components/social/note/NoteCard';
import { _resetEngagement, ensureCounts } from '@/services/social/engagement';
import { __resetNotePreviewCache, noteScope } from '@/services/social/note-preview';
import { discardFeedCache, flushFeedCacheWrites, readFeedCache, writeFeedCache } from '@/services/social/cache';
import { getPreferences, setPreference } from '@/services/preferences/preferences';
import { querySocial } from '@/services/social/pool';
import { CLIENT_TAG } from '@/constants/social/publish';
import { publishReaction, publishRepost } from '@/services/social/publish';

vi.mock('@/hooks/social/profile/useSocialProfile', () => ({ useSocialProfile: () => null }));
vi.mock('@/services/social/pool', async original => ({
  ...await original<object>(), socialRelays: () => ['wss://feed.example'], querySocial: vi.fn(async () => []),
}));

const me = '1'.repeat(64);
const note = finalizeEvent({
  kind: 20, content: 'Album', created_at: 1234,
  tags: [['imeta', 'url https://photo.example/a.jpg', 'm image/jpeg'], ['imeta', 'url https://photo.example/b.mp4', 'm video/mp4']],
}, new Uint8Array(32).fill(3));

beforeEach(() => {
  _resetEngagement();
  __resetNotePreviewCache();
  vi.mocked(querySocial).mockClear();
});

describe('one-tap likes', () => {
  it('keeps both media nodes, playback, carousel and scroll intact through signing and acknowledgement', async () => {
    let acknowledge!: (event: NostrEvent) => void;
    const publishEvent = vi.fn(() => new Promise<NostrEvent>(resolve => { acknowledge = resolve; }));
    const bridge = fakeBridge({ myPubkey: me }, { publishEvent, ensureUserMetadata: vi.fn() });
    const open = vi.fn();
    const { container } = renderWithBridge(<NoteCard note={note} onOpenNote={open} />, bridge);
    const heart = screen.getByTestId('note-react');
    const image = screen.getByTestId('carousel-image');
    const player = screen.getByTestId('carousel-video') as HTMLVideoElement;
    const track = screen.getByTestId('media-carousel-track');
    const changes = vi.fn();
    const observer = new MutationObserver(changes);
    observer.observe(track, { childList: true, subtree: true, attributes: true, attributeFilter: ['src', 'poster'] });
    container.scrollTop = 214;
    track.scrollLeft = 334;
    player.currentTime = 13;
    fireEvent.click(heart);
    expect(heart).toHaveAttribute('aria-pressed', 'true');
    expect(heart).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByTestId('note-repost')).toBeEnabled();
    expect(heart).toHaveTextContent('1');
    fireEvent.click(heart);
    fireEvent.click(heart.parentElement!);
    await waitFor(() => expect(publishEvent).toHaveBeenCalledTimes(1));
    expect(publishEvent).toHaveBeenCalledWith({
      kind: 7, content: '+', tags: [['e', note.id, ''], ['p', note.pubkey], ['k', '20'], CLIENT_TAG],
    }, { extraRelays: getPreferences().socialRelays, mode: 'replace', quiet: true, assertCurrent: expect.any(Function) });
    expect(screen.queryByRole('dialog')).toBeNull();
    await act(async () => { acknowledge({ ...note, pubkey: me, kind: 7, content: '+' }); });
    expect(heart).toHaveAttribute('aria-busy', 'false');
    expect(heart).toHaveTextContent('1');
    expect(open).not.toHaveBeenCalled();
    expect(screen.getByTestId('carousel-video')).toBe(player);
    expect(screen.getByTestId('carousel-image')).toBe(image);
    expect(player.currentTime).toBe(13);
    expect(track.scrollLeft).toBe(334);
    expect(container.scrollTop).toBe(214);
    expect(changes).not.toHaveBeenCalled();
    observer.disconnect();
  });

  it('counts a late echo once and isolates a mounted card when its reader changes', async () => {
    let resolve!: (rows: NostrEvent[]) => void;
    vi.mocked(querySocial).mockReturnValueOnce(new Promise(done => { resolve = done; }));
    const loading = ensureCounts([note.id], noteScope(me, getPreferences().socialRelays, 0));
    const publishEvent = vi.fn().mockResolvedValue({});
    const bridge = fakeBridge({ myPubkey: me }, { publishEvent, ensureUserMetadata: vi.fn() });
    renderWithBridge(<NoteCard note={note} />, bridge);
    const heart = screen.getByTestId('note-react');
    fireEvent.click(heart);
    await waitFor(() => expect(heart).toHaveAttribute('aria-busy', 'false'));
    await act(async () => {
      resolve([{ ...note, kind: 7, pubkey: me, tags: [['e', note.id]], content: '+' }]);
      await loading;
    });
    expect(heart).toHaveTextContent('1');
    expect(heart).toBeDisabled();
    act(() => bridge.stores.myPubkey.set('9'.repeat(64)));
    expect(heart).toHaveAttribute('aria-pressed', 'false');
    expect(heart).toBeEnabled();
    expect(publishEvent.mock.calls[0][1].assertCurrent).toThrow(/context changed/);
  });

  it('rejects stale scopes and unverified or channel targets before signing', async () => {
    const publishEvent = vi.fn().mockResolvedValue({});
    renderWithBridge(<div />, fakeBridge({ myPubkey: me }, { publishEvent }));
    const relays = getPreferences().socialRelays;
    const scope = noteScope(me, relays, 0);
    await expect(publishReaction(note, { scope: noteScope(me, relays, 1) })).rejects.toMatchObject({ name: 'AbortError' });
    await expect(publishReaction({ ...note, tags: [['h', 'group']] }, { scope })).rejects.toThrow();
    await expect(publishReaction({ ...note, content: 'changed' }, { scope })).rejects.toThrow();
    await expect(publishReaction({ ...note, sig: '0'.repeat(128) }, { scope })).rejects.toThrow(/Unverified/);
    expect(publishEvent).not.toHaveBeenCalled();
    await publishReaction(note, { scope });
    try {
      setPreference('socialRelays', ['wss://other.example.org']);
      expect(publishEvent.mock.calls[0][1].assertCurrent).toThrow(/context changed/);
    } finally { setPreference('socialRelays', relays); }
  });

  it('uses the exact signed original for a saved album without replacing its media', async () => {
    const relays = getPreferences().socialRelays;
    const page = `feed:album:${me}` as const;
    writeFeedCache(relays, page, [note]);
    flushFeedCacheWrites();
    const [saved] = readFeedCache(relays, page);
    expect(saved.sig).toBe('');
    const publishEvent = vi.fn().mockResolvedValue({});
    let finish!: (rows: NostrEvent[]) => void;
    vi.mocked(querySocial).mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
    try {
      renderWithBridge(<NoteCard note={saved} />, fakeBridge({ myPubkey: me }, { publishEvent, ensureUserMetadata: vi.fn() }));
      const image = screen.getByTestId('carousel-image');
      const heart = screen.getByTestId('note-react');
      fireEvent.click(heart);
      fireEvent.click(heart);
      expect(heart).toHaveAttribute('aria-busy', 'true');
      await waitFor(() => expect(querySocial).toHaveBeenCalledOnce());
      expect(querySocial).toHaveBeenCalledWith([expect.objectContaining({ ids: [note.id] })], expect.objectContaining({ relays }));
      expect(publishEvent).not.toHaveBeenCalled();
      await act(async () => { finish([note]); });
      expect(publishEvent).toHaveBeenCalledOnce();
      expect(publishEvent.mock.calls[0][0].tags).toEqual([['e', note.id, ''], ['p', note.pubkey], ['k', '20'], CLIENT_TAG]);
      expect(screen.getByTestId('carousel-image')).toBe(image);
      expect(heart).toHaveAttribute('aria-busy', 'false');
      expect(heart).toHaveTextContent('1');
    } finally {
      discardFeedCache(relays, page);
      discardFeedCache(relays, noteScope(me, relays, 0).page!);
    }
  });

  it('does not request a signature when a saved post only yields unrelated or invalid originals', async () => {
    const publishEvent = vi.fn();
    renderWithBridge(<div />, fakeBridge({ myPubkey: me }, { publishEvent }));
    const other = finalizeEvent({ kind: 1, content: 'Another post', created_at: 1, tags: [] }, new Uint8Array(32).fill(2));
    const bad = JSON.parse(JSON.stringify({ ...note, sig: other.sig }));
    const scope = noteScope(me, getPreferences().socialRelays, 0);
    vi.useFakeTimers();
    try {
      vi.mocked(querySocial).mockResolvedValue([other, bad]);
      const rejected = expect(publishReaction({ ...note, sig: '' }, { scope })).rejects.toThrow(/Unverified/);
      await vi.advanceTimersByTimeAsync(2000);
      await rejected;
      expect(querySocial).toHaveBeenCalled();
      expect(publishEvent).not.toHaveBeenCalled();
    } finally {
      vi.mocked(querySocial).mockResolvedValue([]);
      vi.useRealTimers();
    }
  });

  it('keeps the regular activity feedback and guard when reposting an album', async () => {
    const publishEvent = vi.fn().mockResolvedValue({});
    renderWithBridge(<div />, fakeBridge({ myPubkey: me }, { publishEvent }));
    const scope = noteScope(me, getPreferences().socialRelays, 0);
    await publishRepost(note, { scope });
    expect(publishEvent).toHaveBeenCalledWith(expect.objectContaining({ kind: 16, tags: expect.arrayContaining([['k', '20']]) }),
      { extraRelays: scope.relays, mode: 'replace', assertCurrent: expect.any(Function) });
  });
});
