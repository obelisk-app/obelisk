'use client';

import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Event as NostrEvent } from 'nostr-tools';
import { useMyContactList, useMyContactListReady, useMyFollows } from '@/services/nostr-bridge';
import { useMyPubkey } from '@/hooks/session/useSession';
import { readFeedCache } from '@/services/social/cache';
import { cacheIdFor } from '@/services/social/feed-source';
import { usePreferences } from '@/hooks/preferences/usePreferences';
import { useHistoryDismiss } from '@/hooks/common/useHistoryDismiss';
import { useReaderStack } from '@/hooks/social/note/useReaderStack';
import { useFeed, type FeedSource } from '@/hooks/social/feed/useFeed';
import type { ContentFilter } from '@/services/social/kinds';
import type { FeedSort } from '@/services/social/rank';
import type { ComposerMode } from '@/hooks/social/composer/useNoteDraft';
import { feedMediaItems } from '@/services/social/feed-media';
import type { FeedKind } from '@/services/social/feed';
import { lastFeedSelection, selectFeed, type FeedSelection } from '@/services/social/feed-reading';

/**
 * Everything the feed surface remembers: which source, filter and sort are
 * picked, what has taken over the surface (a thread, an article, search),
 * which composer is open, and the feed itself.
 *
 * The feed (and its live tail) is `useFeed`; nothing here puts a timer on it.
 */
export function useFeedScreen({
  onOpenThread,
  onOpenArticle,
}: {
  onOpenThread?: (noteId: string) => void;
  onOpenArticle?: (note: NostrEvent) => void;
}) {
  const follows = useMyFollows();
  const contacts = useMyContactList();
  const contactsReady = useMyContactListReady();
  const relays = usePreferences().socialRelays;
  const owner = useMyPubkey();
  const scrollRef = useRef<HTMLDivElement>(null);
  const scope = JSON.stringify([owner, relays]);
  const [selection, select] = useState<FeedSelection & { scope: string }>(() => {
    const previous = lastFeedSelection(scope);
    if (previous) return { scope, ...previous };
    const globalOnly = owner && typeof navigator !== 'undefined' && navigator.onLine === false
      && !readFeedCache(relays, cacheIdFor({ kind: 'following', authors: [] }, 'all', owner)).length
      && readFeedCache(relays, cacheIdFor({ kind: 'global' }, 'all', owner)).length > 0;
    return { scope, tab: globalOnly ? 'global' : 'following', filter: 'all', sort: 'recent', highlights: false };
  });
  const { tab, filter, sort, highlights: showHighlights } = selection.scope === scope ? selection
    : { tab: 'following', filter: 'all', sort: 'recent', highlights: false } as const;
  if (scope !== selection.scope) select({ scope, tab, filter, sort, highlights: showHighlights });
  useLayoutEffect(() => {
    selectFeed(scope, { tab, filter, sort, highlights: showHighlights });
  }, [scope, tab, filter, sort, showHighlights]);
  const setTab = useCallback((tab: FeedKind) => select(s => ({ ...s, tab })), []);
  const setFilter = useCallback((filter: ContentFilter) => select(s => ({ ...s, filter })), []);
  const setSort = useCallback((sort: FeedSort) => select(s => ({ ...s, sort })), []);
  const resetFilters = useCallback(() => select(s => ({ ...s, sort: 'recent', filter: 'all', highlights: false })), []);
  const [searching, setSearching] = useState(false);
  const [savedOwner, setSavedOwner] = useState<string | null>(null);
  const saved = !!owner && savedOwner === owner;
  const [searchSeed, setSearchSeed] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [composer, setComposer] = useState<ComposerMode | null>(null);
  const reader = useReaderStack();
  const { noteId: openNoteId, article: openArticle } = reader;
  // The back-to-top control can't live inside FeedList: it renders inside
  // the scroller, so a button placed there scrolls away with the notes.
  // FeedList already measures the scroll position, so it reports it here.
  const [feedAtTop, setFeedAtTop] = useState(true);

  // An EOSE without a kind 3 is not an explicit unfollow-all. It ends the
  // skeleton, but only a contact event can invalidate a saved Following page.
  const waitingForContacts = tab === 'following' && !contacts && !follows.length;
  const source = useMemo<FeedSource>(
    () => (tab === 'following' ? { kind: 'following', authors: follows, waitingForContacts } : { kind: 'global' }),
    [tab, follows, waitingForContacts],
  );
  const feed = useFeed(source, relays, filter, sort, filter === 'articles' && showHighlights, undefined,
    !feedAtTop || searching || saved || !!openNoteId || !!openArticle, scrollRef);
  const state = waitingForContacts && !contactsReady && !feed.offline && !feed.notes.length ? { ...feed, loading: true } : feed;

  // A fresh key follows nobody. "Try the Global tab" pointed at a firehose
  // of strangers and left the actual job (find people worth following) to
  // the person who just arrived.
  //
  // Gated on the contact list having actually arrived: `useMyFollows()` is
  // `[]` both for someone who follows nobody and for someone whose kind 3
  // is still in flight, and treating the second as the first showed the
  // starter packs to accounts with hundreds of follows, and kept showing
  // them if the list never landed on the current relay set.
  const noFollows = tab === 'following' && !feed.offline && contactsReady && !follows.length && !feed.notes.length;

  // Stable identities: NoteCard is memoised on its handlers, so inline
  // arrows here would re-render every card in the feed on each keystroke in
  // the composer or tick of the live tail.
  const openThread = onOpenThread ?? reader.openThread;
  const handleOpenArticle = onOpenArticle ?? reader.openArticle;

  const startReply = useCallback((note: NostrEvent) => setComposer({ kind: 'reply', parent: note }), []);
  const startQuote = useCallback((note: NostrEvent) => setComposer({ kind: 'quote', target: note }), []);
  const openTag = useCallback((tag: string) => { setSearchSeed(`#${tag}`); setSearching(true); }, []);

  const mediaItems = useMemo(() => filter === 'media' ? feedMediaItems(state.notes) : [], [state.notes, filter]);

  const openMediaNote = useCallback((_url: string, noteId?: string) => {
    if (noteId) openThread(noteId);
  }, [openThread]);
  const openComposer = useCallback(() => setComposer({ kind: 'note' }), []);
  const closeComposer = useCallback(() => setComposer(null), []);
  const toggleHighlights = useCallback(() => select(s => ({ ...s, highlights: !s.highlights })), []);
  const closeLayer = useHistoryDismiss(Number(searching || saved) + reader.depth, () => {
    if (reader.depth) return reader.back();
    if (saved) return setSavedOwner(null);
    setSearching(false);
    setSearchSeed('');
  });
  // A post landed: close whichever composer sent it and pull it into view.
  const published = () => { setComposer(null); state.refresh(); };

  return {
    follows,
    relays,
    scrollRef, resetFilters,
    tab, setTab,
    filter, setFilter,
    sort, setSort,
    showHighlights, toggleHighlights,
    searching, setSearching, searchSeed, closeLayer,
    saved, openSaved: owner ? () => setSavedOwner(owner) : undefined,
    filtersOpen, setFiltersOpen,
    composer, setComposer, openComposer, closeComposer, published,
    openNoteId, pushThread: reader.pushThread, openArticle,
    feedAtTop, setFeedAtTop,
    state,
    noFollows,
    openThread,
    handleOpenArticle,
    startReply,
    startQuote,
    openTag,
    mediaItems,
    openMediaNote,
  };
}
