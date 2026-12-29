'use client';

/**
 * The read side of `useFeed`: warm the signals a page needs (engagement
 * counts, author profiles), drop muted and blocked authors and sourced
 * highlights, group reposts, and order the window by `sort`, re-ranking for
 * a bounded while as late signals land.
 */
import { useEffect, useMemo, useState } from 'react';
import type { Event as NostrEvent } from 'nostr-tools';
import { useModerationStore } from '@/store/moderation';
import { useMyFollows } from '@/services/nostr-bridge';
import { useNoteScope } from '@/hooks/social/note/useNoteScope';
import { wotEngine } from '@/services/wot';
import { applyModeration } from '@/services/social/feed';
import { filterFeedHighlights } from '@/services/social/highlights';
import { ensureCounts, getCounts } from '@/services/social/engagement';
import { ensureSocialProfiles } from '@/services/social/profiles';
import { applySort, type FeedSort } from '@/services/social/rank';
import { embeddedRepostEvent, groupReposts, isRepost, repostTarget } from '@/services/social/repost';

/** How often to re-score while late signals are still arriving. */
const SETTLE_INTERVAL_MS = 4000;
/** How many of those passes to run before the order is left alone. */
const SETTLE_TICKS = 5;

/** Fetch the counts and names the cards on screen will ask for. */
export function useFeedSignals(notes: readonly NostrEvent[], sort: FeedSort, offline = false): void {
  const scope = useNoteScope();
  const targets = useMemo(() => notes.slice(0, sort === 'top' ? 100 : 40).map(note => {
    if (!isRepost(note)) return note.id;
    return embeddedRepostEvent(note)?.id ?? repostTarget(note)?.id ?? note.id;
  }), [notes, sort]);
  // Engagement counts for whatever is on screen.
  useEffect(() => {
    if (offline || notes.length === 0) return;
    void ensureCounts(targets.slice(0, 40), scope);
  }, [targets, notes.length, offline, scope]);

  // Ranking needs counts for more than the visible top. Warming the whole
  // window would be wasteful, but ranking on mostly-zero counts is just
  // chronological with extra steps.
  useEffect(() => {
    if (offline || sort !== 'top' || notes.length === 0) return;
    void ensureCounts(targets, scope);
  }, [targets, notes.length, sort, offline, scope]);

  // Author names, in ONE query for the whole page. Resolving per card meant
  // ~50 round trips for data that fits in a single `authors` filter, and the
  // cards that lost the race just showed a truncated npub.
  useEffect(() => {
    if (offline || notes.length === 0) return;
    void ensureSocialProfiles(notes.map((note) => note.pubkey));
  }, [notes, offline]);
}

export function useRankedFeed(
  notes: NostrEvent[],
  sort: FeedSort,
  /** The feed key: restarts the settle window when the feed changes. */
  key: string,
  showHighlights: boolean,
  pending: NostrEvent[] = [],
  reading = false,
) {
  const follows = useMyFollows();
  const scope = useNoteScope().key;
  const muted = useModerationStore(state => state.mutedPubkeys);
  const blocked = useModerationStore(state => state.blockedPubkeys);
  const project = useMemo(() => {
    const hidden = new Set([...muted, ...blocked]);
    return (raw: NostrEvent[]) => {
      const rows = applyModeration(filterFeedHighlights(raw, { includeSourced: showHighlights }), pk => hidden.has(pk));
      return groupReposts(rows.filter(note => !hidden.size || !isRepost(note)
        || !hidden.has(embeddedRepostEvent(note)?.pubkey ?? repostTarget(note)?.author ?? '')));
    };
  }, [muted, blocked, showHighlights]);
  const { notes: visible, repostersByTarget } = useMemo(() => {
    const grouped = project(notes);
    for (const row of grouped.notes) {
      if (!isRepost(row)) continue;
      const target = repostTarget(row)?.id ?? embeddedRepostEvent(row)?.id;
      const people = target && grouped.repostersByTarget.get(target);
      if (people) grouped.repostersByTarget.set(row.id, people);
    }
    return grouped;
  }, [project, notes]);
  const pendingCount = useMemo(() => {
    if (!pending.length) return 0;
    const represented = new Set(visible.map(row => isRepost(row)
      ? repostTarget(row)?.id ?? embeddedRepostEvent(row)?.id ?? row.id : row.id));
    return project(pending).notes.filter(row => !represented.has(isRepost(row)
      ? repostTarget(row)?.id ?? embeddedRepostEvent(row)?.id ?? row.id : row.id)).length;
  }, [project, pending, visible]);

  // Re-rank when late signals land. Counts and WoT verdicts resolve after the
  // notes do, so a score computed once would be a score computed on zeros.
  //
  // Bounded, though. This used to poll every four seconds for as long as the
  // feed was mounted, which meant a "Top" feed quietly resorted itself under
  // whoever was reading it, forever, long after every count had arrived.
  // Signals settle within seconds of a page landing; after that, movement is
  // just the list rearranging for no reason the reader can see.
  const [signalTick, setSignalTick] = useState(0);
  useEffect(() => {
    if (sort !== 'top' || reading) return;
    const bump = () => setSignalTick((n) => n + 1);
    const offWot = wotEngine.on('verdicts-changed', bump);
    // Counts arrive in batches; a slow poll is cheaper than subscribing to
    // every note id and re-rendering per arrival.
    let ticks = 0;
    const timer = setInterval(() => {
      bump();
      if (++ticks >= SETTLE_TICKS) { clearInterval(timer); offWot(); }
    }, SETTLE_INTERVAL_MS);
    return () => { offWot(); clearInterval(timer); };
    // `key` restarts the window when the feed changes; `notes.length` when a
    // page lands, which is when fresh signals are actually pending.
  }, [sort, key, notes.length, reading]);

  const followSet = useMemo(() => new Set(follows), [follows]);

  const ordered = useMemo(
    () => applySort(visible, sort, {
      counts: (id) => getCounts(id, scope),
      isFollowed: (pubkey) => followSet.has(pubkey),
      repostersOf: (noteId) => repostersByTarget.get(noteId) ?? [],
      wotDistance: (pubkey) => wotEngine.getDistance(pubkey),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [visible, sort, followSet, repostersByTarget, signalTick, scope],
  );

  return { ordered, repostersByTarget, pendingCount };
}
