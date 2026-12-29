'use client';

import { useCallback, useMemo, useState } from 'react';
import type { Event as NostrEvent } from 'nostr-tools';
import { useMyContactList, useMyContactListReady, useMyFollows } from '@/services/nostr-bridge';
import { useMyPubkey } from '@/hooks/session/useSession';
import { readFeedCache } from '@/services/social/cache';
import { cacheIdFor } from '@/services/social/feed-source';
import { usePreferences } from '@/hooks/preferences/usePreferences';
import { useHistoryDismiss } from '@/hooks/common/useHistoryDismiss';
import { useFeed, type FeedSource } from '@/hooks/social/feed/useFeed';
import type { ContentFilter } from '@/services/social/kinds';
import type { FeedSort } from '@/services/social/rank';
import type { ComposerMode } from '@/hooks/social/composer/useNoteDraft';
import { feedMediaItems } from '@/services/social/feed-media';
import type { FeedKind } from '@/services/social/feed';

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
  const [selection, select] = useState<{ owner: typeof owner; tab: FeedKind }>(() => {
    const globalOnly = owner && typeof navigator !== 'undefined' && navigator.onLine === false
      && !readFeedCache(relays, cacheIdFor({ kind: 'following', authors: [] }, 'all', owner)).length
      && readFeedCache(relays, cacheIdFor({ kind: 'global' }, 'all', owner)).length > 0;
    return { owner, tab: globalOnly ? 'global' : 'following' };
  });
  const tab = selection.owner === owner ? selection.tab : 'following';
  const setTab = useCallback((tab: FeedKind) => select({ owner, tab }), [owner]);
  const [filter, setFilter] = useState<ContentFilter>('all');
  const [sort, setSort] = useState<FeedSort>('recent');
  // Only meaningful under the Articles filter, which is the one place a
  // stream of quoted paragraphs is something a reader might be after.
  const [showHighlights, setShowHighlights] = useState(false);
  const [searching, setSearching] = useState(false);
  const [searchSeed, setSearchSeed] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [composer, setComposer] = useState<ComposerMode | null>(null);
  const [openNoteId, setOpenNoteId] = useState<string | null>(null);
  const [openArticle, setOpenArticle] = useState<NostrEvent | null>(null);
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
  const feed = useFeed(source, relays, filter, sort, showHighlights, undefined, !feedAtTop || searching || !!openNoteId || !!openArticle);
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
  const openThread = useCallback((noteId: string) => {
    if (onOpenThread) onOpenThread(noteId);
    else setOpenNoteId(noteId);
  }, [onOpenThread]);

  // `useCallback` is load-bearing here, not hygiene: NoteCard's memo
  // comparator checks these by reference, so an inline arrow re-renders every
  // card in the feed on each parent render.
  const handleOpenArticle = useCallback((note: NostrEvent) => {
    if (onOpenArticle) onOpenArticle(note);
    else setOpenArticle(note);
  }, [onOpenArticle]);

  const startReply = useCallback((note: NostrEvent) => setComposer({ kind: 'reply', parent: note }), []);
  const startQuote = useCallback((note: NostrEvent) => setComposer({ kind: 'quote', target: note }), []);
  const openTag = useCallback((tag: string) => { setSearchSeed(`#${tag}`); setSearching(true); }, []);

  const mediaItems = useMemo(() => filter === 'media' ? feedMediaItems(state.notes) : [], [state.notes, filter]);

  const openMediaNote = useCallback((_url: string, noteId?: string) => {
    if (noteId) openThread(noteId);
  }, [openThread]);
  const openComposer = useCallback(() => setComposer({ kind: 'note' }), []);
  const closeComposer = useCallback(() => setComposer(null), []);
  const toggleHighlights = useCallback(() => setShowHighlights((value) => !value), []);
  const closeLayer = useHistoryDismiss(Number(searching) + Number(!!openNoteId || !!openArticle), () => {
    if (openNoteId) return setOpenNoteId(null);
    if (openArticle) return setOpenArticle(null);
    setSearching(false);
    setSearchSeed('');
  });
  // A post landed: close whichever composer sent it and pull it into view.
  const published = () => { setComposer(null); state.refresh(); };

  return {
    follows,
    relays,
    tab, setTab,
    filter, setFilter,
    sort, setSort,
    showHighlights, toggleHighlights,
    searching, setSearching, searchSeed, closeLayer,
    filtersOpen, setFiltersOpen,
    composer, setComposer, openComposer, closeComposer, published,
    openNoteId, setOpenNoteId,
    openArticle, setOpenArticle,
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
