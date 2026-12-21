'use client';

import { useCallback, useRef, useState } from 'react';
import type { Event as NostrEvent } from 'nostr-tools';
import { useTranslations } from 'next-intl';
import { useBridge, type JsUserMetadata } from '@/services/nostr-bridge';
import { usePreferences } from '@/hooks/preferences/usePreferences';
import type { ComposerMode } from '@/hooks/social/composer/useNoteDraft';
import { copyWithToast } from '@/services/common/clipboard';
import { displayNameFor } from '@/utils/identity/display-name';
import { safeNpub } from '@/utils/identity/short-npub';
import { scrollBehavior } from '@/utils/layout/scroll-behavior';
import { useProfileMeta } from './useProfileMeta';
import { useProfileFollow } from './useProfileFollow';
import { useProfileFeed } from './useProfileFeed';

/**
 * A profile with its feed: the kind 0, following, the feed tabs on the
 * social relays, and what is open over it (a composer, a thread, an
 * article, a media item).
 */
export function useNostrProfile(pubkey: string, initialMeta: Partial<JsUserMetadata> | null, initialNotes?: NostrEvent[]) {
  const t = useTranslations();
  const meta = useProfileMeta(pubkey, initialMeta);
  const relays = usePreferences().socialRelays;
  const follow = useProfileFollow(pubkey, relays);
  const { tab, setTab, state, visibleNotes, media } = useProfileFeed(pubkey, relays, initialNotes);
  const bridge = useBridge();
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const reload = state.refresh;
  const refresh = useCallback(() => {
    reload();
    if (bridge) void Promise.resolve().then(() => bridge.refreshUserMetadata(pubkey)).catch(() => {});
  }, [bridge, pubkey, reload]);

  const [composer, setComposer] = useState<ComposerMode | null>(null);
  const [expandedMedia, setExpandedMedia] = useState<string | null>(null);
  const [openNoteId, setOpenNoteId] = useState<string | null>(null);
  const [openArticle, setOpenArticle] = useState<NostrEvent | null>(null);
  const [historyOwner, setHistoryOwner] = useState<string>();
  // The You tab scrolls its header and all four feeds in the same element.
  // Reattach after returning from an inline thread or article.
  const [scrolled, setScrolled] = useState<HTMLDivElement | null>(null);
  const ownProfileRef = useCallback((node: HTMLDivElement | null) => {
    scrollRef.current = node;
    if (!node) return;
    const update = () => setScrolled(node.scrollTop > Math.max(360, node.clientHeight / 2) ? node : null);
    update();
    node.addEventListener('scroll', update, { passive: true });
    return () => {
      node.removeEventListener('scroll', update);
      scrollRef.current = null;
      setScrolled(null);
    };
  }, []);
  const displayName = displayNameFor(pubkey, meta);

  // Stable identity: NoteCard's memo compares handlers by reference.
  const handleOpenArticle = useCallback((note: NostrEvent) => setOpenArticle(note), []);
  const startReply = useCallback((note: NostrEvent) => setComposer({ kind: 'reply', parent: note }), []);
  const startQuote = useCallback((note: NostrEvent) => setComposer({ kind: 'quote', target: note }), []);

  return {
    meta,
    follow,
    isMe: follow.isMe,
    ownProfileRef,
    scrollRef, refresh,
    backToTop: scrolled ? () => scrolled.scrollTo({ top: 0, behavior: scrollBehavior() }) : undefined,
    displayName,
    tab,
    setTab,
    state,
    visibleNotes,
    media,
    composer,
    expandedMedia,
    openNoteId,
    openArticle,
    historyOpen: follow.isMe && historyOwner === pubkey,
    showHistory: () => setHistoryOwner(pubkey),
    closeHistory: () => setHistoryOwner(undefined),
    setExpandedMedia,
    setOpenNoteId,
    closeMedia: () => setExpandedMedia(null),
    closeNote: () => setOpenNoteId(null),
    closeArticle: () => setOpenArticle(null),
    handleOpenArticle,
    startReply,
    startQuote,
    composeNote: () => setComposer({ kind: 'note' }),
    closeComposer: () => setComposer(null),
    /** A new post: close the composer, show Posts, and reload so it appears. */
    notePublished: () => {
      setComposer(null);
      setTab('posts');
      state.refresh();
    },
    /** A reply or quote: close the composer and reload, staying on the tab. */
    replyPublished: () => {
      setComposer(null);
      state.refresh();
    },
    copyNpub: () => copyWithToast(safeNpub(pubkey), t('social.profileFeed.npubCopied'), displayName),
  };
}
