import type { Event, Filter } from 'nostr-tools';
import { RECENT_CHANNEL_WINDOW_SECONDS } from '@/constants/chat/channel-prefs';
import { KIND_GROUP_CHAT_MESSAGE } from '@/constants/nostr/nip-kinds';
import { getChannelPref, useChannelPrefsStore } from '@/store/chat/channel-prefs';
import { channelHierarchy } from '@/utils/chat/channel/channel-hierarchy';
import { getTag } from '../../common/event-tags';
import type { PingsContext } from './pings';

const QUERY_LIMIT = 200;
const QUERY_TIMEOUT_MS = 4000;
const QUERY_CONCURRENCY = 4;

/** Stream old direct tags independently of bulk history and subchannel migration.
 * The live REQ owns the adjacent 30s, so a historical hit cannot silence a live alert. */
export function startMentionHistory(ctx: PingsContext, relay: string, liveSince: number, recover: (event: Event) => void) {
  const session = ctx.session();
  const owner = session?.pubKeyHex;
  if (!owner || !relay) return () => {};
  const filter = { kinds: [KIND_GROUP_CHAT_MESSAGE], '#p': [owner], limit: QUERY_LIMIT,
    since: Math.floor(Date.now() / 1000) - RECENT_CHANNEL_WINDOW_SECONDS, until: liveSince - 1 };
  const delivered = new Set<string>();
  const pending = new Map<string, Event>();
  let stopped = false;
  let finished = false;
  let release: (() => void) | undefined;
  const current = () => !stopped && ctx.session() === session && ctx.currentRelayUrl.get() === relay;
  const receive = (ev: Event) => {
    if (!current() || delivered.size >= QUERY_LIMIT || delivered.has(ev.id) || ev.kind !== KIND_GROUP_CHAT_MESSAGE
      || ev.pubkey === owner || ev.created_at < filter.since || ev.created_at > filter.until || ev.content.length > 65536
      || !ev.tags.some(([key, value]) => key === 'p' && value === owner)) return;
    const group = getTag(ev, 'h');
    if (!group || ev.tags.filter(tag => tag[0] === 'h').length !== 1) return;
    delivered.add(ev.id);
    if (ctx.groups.get().some(g => g.id === group)) recover(ev);
    else pending.set(ev.id, ev);
  };
  // Channel metadata is a separate stream. EOSE here says nothing about it.
  const unsubscribe = ctx.groups.subscribe(groups => {
    if (!current() || !pending.size) return;
    const known = new Set(groups.map(g => g.id));
    for (const [id, ev] of pending) {
      if (!known.has(getTag(ev, 'h')!)) continue;
      pending.delete(id);
      recover(ev);
    }
  });
  const finish = (fallback = false) => {
    if (finished) return;
    finished = true;
    clearTimeout(timer);
    release?.();
    if (fallback && current() && ctx.queryRelaysWithConfidence) {
      void ctx.queryRelaysWithConfidence([relay], filter, QUERY_TIMEOUT_MS, { cache: 'fresh' })
        .then(({ events }) => events.forEach(receive)).catch(() => {});
    }
  };
  const timer = setTimeout(() => finish(true), QUERY_TIMEOUT_MS * 2);
  const sub = ctx.subscribeWatched([relay], filter, ev => { if (!finished) receive(ev); }, () => finish(),
    { priority: 'active', affectsRelayAccess: false, onQuotaOrRateLimitClose: () => finish(true) });
  if (finished) sub.close();
  else {
    ctx.track(sub);
    release = () => ctx.closeTracked(sub);
  }
  return () => { stopped = true; finish(); unsubscribe(); pending.clear(); };
}

export async function catchUpChannelActivity(ctx: PingsContext, relay: string, active = () => true): Promise<void> {
  const session = ctx.session();
  const owner = session?.pubKeyHex;
  if (!owner || !relay || !ctx.queryRelaysWithConfidence) return;
  const isCurrent = () => active() && session === ctx.session() && relay === ctx.currentRelayUrl.get();
  const base = { kinds: [KIND_GROUP_CHAT_MESSAGE], since: Math.floor(Date.now() / 1000) - RECENT_CHANNEL_WINDOW_SECONDS };
  const query = async (filter: Filter) => {
    if (!isCurrent()) return;
    try {
      // Relay entry and reconnect should include messages since the last visit.
      const { events, complete } = await ctx.queryRelaysWithConfidence([relay], filter, QUERY_TIMEOUT_MS, { cache: 'fresh' });
      if (!isCurrent()) return;
      let matched = false;
      for (const event of events) {
        const id = getTag(event, 'h');
        if (!id || event.kind !== KIND_GROUP_CHAT_MESSAGE || (filter['#h'] && !filter['#h'].includes(id))) continue;
        const participated = event.pubkey === owner;
        if (filter.authors && !participated) continue;
        useChannelPrefsStore.getState().recordActivity(relay, id, event.created_at, participated);
        matched ||= participated;
      }
      return { complete, matched };
    } catch {
      // Activity catch-up is best effort. The live stream remains active.
    }
  };

  // Existing signed messages in the relay-specific cache or timeline can
  // establish participation even if the three-day history window has passed.
  for (const [id, messages] of Object.entries(ctx.messagesByGroup.get())) {
    const participation = messages.findLast((message) => !message.pending && !message.failed
      && message.pubkey === owner);
    if (participation) useChannelPrefsStore.getState().recordActivity(relay, id, participation.createdAt, true);
    const latest = messages.findLast((message) => !message.pending && !message.failed);
    if (latest) useChannelPrefsStore.getState().recordActivity(relay, id, latest.createdAt, false);
  }

  await query({ ...base, authors: [owner], limit: QUERY_LIMIT });

  const { childrenByParent } = channelHierarchy(ctx.groups.get());
  const subchannels = Object.values(childrenByParent).flat();
  const queryLatest = (id: string) => query({ kinds: base.kinds, '#h': [id], limit: 1 });
  const migrate = async (id: string) => {
    const pref = getChannelPref(relay, id);
    if (pref.unfollowed) return;
    if (pref.followed) {
      await queryLatest(id);
      return;
    }
    if (pref.historyChecked) return;

    // A single qualifying event establishes participation, regardless of age.
    const target = { kinds: base.kinds, '#h': [id], limit: 1 };
    const posted = await query({ ...target, authors: [owner] });
    if (!isCurrent()) return;
    if (posted?.matched) await queryLatest(id);
    else if (posted?.complete) {
      useChannelPrefsStore.getState().markHistoryChecked(relay, id);
    }
  };

  for (let offset = 0; offset < subchannels.length && isCurrent(); offset += QUERY_CONCURRENCY / 2) {
    await Promise.all(subchannels.slice(offset, offset + QUERY_CONCURRENCY / 2).map(migrate));
  }
}
