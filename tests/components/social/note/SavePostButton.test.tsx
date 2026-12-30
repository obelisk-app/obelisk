import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { finalizeEvent } from 'nostr-tools/pure';
import { fakeBridge } from '@tests/support/fake-bridge';
import { userMetadataFixture } from '@tests/support/mocks/nostr-bridge';
import { renderWithBridge } from '@tests/support/render-with-bridge';
import { ensureSavedPostsForAccount, updateSavedPost, useSavedPostsStore, watchSavedPosts } from '@/store/social/saved-posts';
import { useModerationStore } from '@/store/moderation';
import { quotaSafeLocalStorage } from '@/services/common/quota-safe-storage';
import SavePostButton from '@/components/social/note/SavePostButton';
import SavedPosts from '@/components/social/feed/SavedPosts';

const owner = '1'.repeat(64);
const second = '2'.repeat(64);
const post = (kind = 1, tags: string[][] = [], content = 'Local reading list') =>
  finalizeEvent({ kind, tags, content, created_at: 1234 }, new Uint8Array(32).fill(3));
const note = post();
const entry = { id: note.id, author: note.pubkey, time: 1234, excerpt: note.content };
const entries = () => useSavedPostsStore.getState().entries;

beforeEach(() => {
  localStorage.clear();
  ensureSavedPostsForAccount(owner);
});
afterEach(() => {
  vi.restoreAllMocks();
  act(() => ensureSavedPostsForAccount(null));
});

describe('Saved public posts', () => {
  it.each(['en', 'es', 'pt'] as const)('updates every visible control and opens the exact revision in %s', locale => {
    const publishEvent = vi.fn();
    const open = vi.fn();
    const article = post(30023, [['d', 'issue:2'], ['title', 'Issue two']], 'An article body');
    const bridge = fakeBridge({ myPubkey: owner }, { publishEvent });
    renderWithBridge(<><SavePostButton note={article} /><SavePostButton note={article} />
      <SavedPosts onBack={vi.fn()} onOpen={open} /></>, bridge, { locale });
    const [one, two] = screen.getAllByTestId('note-save');
    fireEvent.click(one);
    expect(two).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('saved-open')).toHaveTextContent('Issue two');
    expect(entries()).toEqual([{ ...entry, id: article.id, excerpt: 'Issue two' }]);
    fireEvent.click(screen.getByTestId('saved-open'));
    expect(open).toHaveBeenCalledWith(article.id);
    act(() => useModerationStore.getState().toggleMute(article.pubkey));
    expect(screen.queryByTestId('saved-open')).toBeNull();
    act(() => useModerationStore.getState().toggleMute(article.pubkey));
    act(() => bridge.stores.myMutes.set([article.pubkey]));
    expect(screen.queryByTestId('saved-open')).toBeNull();
    fireEvent.click(one);
    expect(entries()).toHaveLength(1);
    act(() => bridge.stores.myMutes.set([]));
    fireEvent.click(screen.getByTestId('saved-remove'));
    expect(one).toHaveAttribute('aria-pressed', 'false');
    expect(publishEvent).not.toHaveBeenCalled();
    expect(entries()).toEqual([]);
  });
  it('restores only the selected account and rejects stale writes and malformed entries', () => {
    expect(updateSavedPost(owner, note.id, entry)).toBe('ok');
    ensureSavedPostsForAccount(null);
    expect(entries()).toEqual([]);
    localStorage.setItem(`obelisk:saved-posts:${second}`, JSON.stringify({ version: 1, state: { entries: [{ ...entry, id: 'invalid' }] } }));
    ensureSavedPostsForAccount(second);
    expect(updateSavedPost(owner, note.id)).toBe('failed');
    expect(entries()).toEqual([]);
    ensureSavedPostsForAccount(owner);
    expect(entries()).toEqual([entry]);
  });
  it('recovers from unreadable JSON without leaking the previous account or needing another login', () => {
    expect(updateSavedPost(owner, note.id, entry)).toBe('ok');
    localStorage.setItem(`obelisk:saved-posts:${second}`, '{');
    ensureSavedPostsForAccount(second);
    expect(useSavedPostsStore.getState()).toMatchObject({ owner: second, entries: [] });
    expect(updateSavedPost(second, note.id, entry)).toBe('ok');
  });
  it('shows late cached names without requesting profiles or exposing the saved list', () => {
    const ensureUserMetadata = vi.fn();
    const bridge = fakeBridge({ myPubkey: owner }, { ensureUserMetadata });
    updateSavedPost(owner, note.id, entry);
    renderWithBridge(<SavedPosts onBack={vi.fn()} onOpen={vi.fn()} />, bridge);
    act(() => bridge.stores.userMetadata.set({ [note.pubkey]: userMetadataFixture({ pubkey: note.pubkey, name: 'Milo', createdAt: 1234 }) }));
    expect(screen.getByTestId('saved-open')).toHaveTextContent('Milo');
    expect(ensureUserMetadata).not.toHaveBeenCalled();
  });
  it('cannot save DMs, groups, ephemeral notes or wrappers, and suppresses sensitive excerpts', () => {
    const rows = [post(4), post(14), post(9), post(1, [['h', 'secret']]), post(1, [['expiration', '4000000000']]), post(6), post(1111, [['content-warning']])];
    renderWithBridge(<>{rows.map(e => <SavePostButton key={e.id} note={e} />)}</>, fakeBridge({ myPubkey: owner }));
    fireEvent.click(screen.getByTestId('note-save'));
    expect(entries()).toEqual([{ ...entry, id: rows.at(-1)!.id, excerpt: '' }]);
  });
  it('checks the id of an unsigned display snapshot, including a reply', () => {
    const reply = post(1, [['e', note.id, '', 'reply']]);
    const { rerender } = renderWithBridge(<SavePostButton note={{ ...reply, sig: '', content: 'damaged' }} />, fakeBridge({ myPubkey: owner }));
    fireEvent.click(screen.getByTestId('note-save'));
    expect(entries()).toEqual([]);
    rerender(<SavePostButton note={{ ...reply, sig: '' }} />);
    fireEvent.click(screen.getByTestId('note-save'));
    expect(entries()[0]?.id).toBe(reply.id);
  });
  it('checks a changed signature even if the old verification flag is present', () => {
    const changed = { ...post(), sig: '0'.repeat(128) };
    renderWithBridge(<SavePostButton note={changed} />, fakeBridge({ myPubkey: owner }));
    fireEvent.click(screen.getByTestId('note-save'));
    expect(entries()).toEqual([]);
  });
  it('responds to another tab and rolls back a failed write', () => {
    const stop = watchSavedPosts(owner);
    const key = `obelisk:saved-posts:${owner}`;
    localStorage.setItem(key, JSON.stringify({ version: 1, state: { entries: [entry] } }));
    window.dispatchEvent(new StorageEvent('storage', { key }));
    expect(entries()).toEqual([entry]);
    vi.spyOn(quotaSafeLocalStorage, 'setItem').mockImplementation(() => {});
    expect(updateSavedPost(owner, note.id)).toBe('failed');
    expect(entries()).toEqual([entry]);
    stop();
  });
  it('never silently drops the oldest bookmark', () => {
    const rows = Array.from({ length: 500 }, (_, i) => ({ ...entry, id: i.toString(16).padStart(64, '0') }));
    useSavedPostsStore.setState({ entries: rows });
    expect(updateSavedPost(owner, note.id, entry)).toBe('full');
    expect(entries()).toEqual(rows);
  });
});
