import { catchUpChannelActivity, startMentionHistory } from './recent-activity';
/**
 * Group pings: the relay-wide live kind 9 REQ on the active relay, the
 * background watch of recently used relays, and the one place a kind 9
 * becomes a mention / reply card and a chime (`deliverGroupPing`). Pure move
 * from `client.ts` (round 4 plan, step 9). The watcher's REQs and its
 * `'watch'` AUTH leases are the hub's (step 6), reached through `deps`.
 */
import { recordMemberActivity } from '@/services/chat/members/presence';
import { translate } from '@/i18n/runtime';
import { ExpiryTimer, expiration, expired } from './expiration';
import type { Event as NostrEvent, Filter } from 'nostr-tools';
import { KIND_GROUP_CHAT_MESSAGE, KIND_GROUP_METADATA } from '@/constants/nostr/nip-kinds';
import { getPreferences } from '@/services/preferences/preferences';
import { extractMentionPubkeysFromMessage } from '@/utils/message-text/mentions';
import { announceIncoming } from '@/services/notifications/alert';
import { classifyGroupPing, groupPingTitle, previewText, replyTargetId } from '@/services/notifications/classify';
import { useNotificationsStore, type MentionReason } from '@/store/notifications';
import { useReadStateStore } from '@/store/read-state';
import { useModerationStore } from '@/store/moderation';
import { wotEngine } from '@/services/wot/engine';
import { getChannelPref, isChannelMuted, notifyLevel, useChannelPrefsStore } from '@/store/chat/channel-prefs';
import {
  BackgroundRelayWatcher,
  backgroundTargets,
  loadRecentRelays,
  touchRecentRelay,
  type WatchHold,
  type WatchStreamCallbacks,
} from '../../relay/background-watch';
import { cacheGet } from '../../cache/cache';
import { getTag } from '../../common/event-tags';
import { normalizeRelayUrl } from '@/utils/relay-url/normalize';
import type { BridgeContext } from '../../facade/context';
import type { JsGroup, JsMessage } from '../../common/types';

export type PingsContext = Pick<
  BridgeContext,
  'session' | 'relays' | 'currentRelayUrl' | 'configuredRelays' | 'isLoggedIn' | 'groups' | 'messagesByGroup' | 'subscribeWatched' | 'track' | 'closeTracked' | 'queryRelaysWithConfidence'
>;

export interface PingsDeps {
  /** A watch REQ on the hub's registry (`'background'` priority, no access reporting: not the browsed relay). */
  subscribeWatch(relay: string, filter: Filter, cb: WatchStreamCallbacks): WatchHold;
  /** `hub.acquireAuthLease(relay, 'watch')`: the hub answers NIP-42 on a relay only while it is watched. */
  acquireWatchLease(relay: string): WatchHold;
  /** A channel with its own kind 9 stream runs the full ingest (and the same notification). */
  hasOwnMessageStream(groupId: string): boolean;
  ingestMessage(groupId: string, ev: NostrEvent, quietHistory?: boolean): void;
  fetchGroupMetadata(groupId: string): Promise<boolean>;
  isMuted(pubkey: string): boolean;
  ensureUserMetadata(pubkey: string): void;
  /** Best-effort display name for OS popups; never blocks on a fetch. */
  displayNameFor(pubkey: string): string;
}

export interface GroupPing {
  relay: string;
  channelId: string;
  ev: NostrEvent;
  reason: MentionReason | null;
  watching: boolean;
  where: string | null;
}

// A background watch can receive a mention while its channel has no timeline.
// Only inspect the active store at wake-up, never retain account data here.
const mentionExpiry = new ExpiryTimer(() => {
  const cards = useNotificationsStore.getState().mentionsByRelay;
  const next = { ...cards };
  let changed = false;
  for (const [relay, list] of Object.entries(cards)) {
    const kept = mentionExpiry.keep(list);
    if (kept === list) continue;
    changed = true;
    if (kept.length) next[relay] = kept;
    else delete next[relay];
  }
  if (changed) useNotificationsStore.setState({ mentionsByRelay: next });
});

export class PingsModule {
  /**
   * Mentions/replies on the last few relays the user used but isn't
   * browsing. See `background-watch.ts` for the scope and privacy argument.
   */
  private readonly backgroundWatcher: BackgroundRelayWatcher;
  private stopActivity: (() => void) | undefined;
  private readonly metadataPending = new Set<string>();
  private readonly lastMentionAlert = new Map<string, number>();

  constructor(
    private readonly ctx: PingsContext,
    private readonly deps: PingsDeps,
  ) {
    this.backgroundWatcher = new BackgroundRelayWatcher({
      subscribe: (relay, filter, cb) => deps.subscribeWatch(relay, filter, cb),
      acquireLease: (relay) => deps.acquireWatchLease(relay),
      onEvent: (relay, ev) => this.ingestPing(relay, ev, 'background'),
      // Start from the relay's mention cursor so pings that landed while the
      // app was closed still produce a card (they're too old to chime).
      sinceFor: (relay) => Math.floor(Math.max(useNotificationsStore.getState().mentionCursorByRelay[relay] ?? 0, Date.now() - 86400000) / 1000),
    });
  }

  /** The user opened or posted on `relay`: it joins the MRU the watch follows. */
  recordRelayUse(relay: string): void {
    const me = this.ctx.session()?.pubKeyHex;
    if (!me) return;
    const before = loadRecentRelays(me).join('|');
    const after = touchRecentRelay(me, relay).join('|');
    if (before !== after) this.syncBackgroundWatch();
  }

  syncBackgroundWatch(): void {
    const me = this.ctx.session()?.pubKeyHex ?? null;
    if (!me || !this.ctx.isLoggedIn.get() || !getPreferences().backgroundRelayWatch) {
      this.backgroundWatcher.stop();
      return;
    }
    this.backgroundWatcher.sync(
      me,
      backgroundTargets(loadRecentRelays(me), this.ctx.currentRelayUrl.get(), this.ctx.configuredRelays.get(), getPreferences().relayPins[me]),
    );
  }

  watchedRelays(): string[] {
    return this.backgroundWatcher.watched;
  }

  stop(): void {
    this.lastMentionAlert.clear();
    this.backgroundWatcher.stop();
    this.stopActivity?.();
    this.stopActivity = undefined;
  }

  subscribeLivePings(): void {
    const relay = this.ctx.currentRelayUrl.get();
    this.stopActivity?.();
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let running = false;
    let rerun = false;
    let recent = false;
    const session = this.ctx.session();
    const current = () => active && this.ctx.session() === session && this.ctx.currentRelayUrl.get() === relay;
    const enabled = () => useReadStateStore.getState().groupSync?.[normalizeRelayUrl(relay)] !== 0;
    const recover = (ev: NostrEvent) => {
      const group = getTag(ev, 'h');
      const moderation = useModerationStore.getState();
      if (!group || !current() || !wotEngine.isAllowed(ev.pubkey, ev.kind) || this.deps.isMuted(ev.pubkey)
        || moderation.isMuted(ev.pubkey) || moderation.isBlocked(ev.pubkey) || ev.tags.filter(tag => tag[0] === 'h').length !== 1
        || !this.ctx.groups.get().some(g => g.id === group)) return;
      this.deps.ingestMessage(group, ev, true);
    };
    const refresh = () => {
      if (!current()) return;
      if (running) { rerun = true; return; }
      if (timer) return;
      timer = setTimeout(() => {
        timer = undefined;
        if (!current()) return;
        running = true;
        if (enabled() && !recent && this.ctx.groups.get().length && this.ctx.queryRelaysWithConfidence) {
          recent = true;
          void this.ctx.queryRelaysWithConfidence([relay], { kinds: [KIND_GROUP_CHAT_MESSAGE], since: Math.floor(Date.now() / 1000) - 86400, limit: 500 }, 8000, { cache: 'fresh' })
            .then(({ events, complete }) => {
              if (active && enabled()) events.slice(0, 500).forEach(recover);
              recent = complete && enabled();
            }).catch(() => { recent = false; });
        }
        void catchUpChannelActivity(this.ctx, relay, current).finally(() => {
          running = false;
          if (rerun) { rerun = false; refresh(); }
        });
      }, 250);
    };
    const prefix = `${normalizeRelayUrl(relay)}|`;
    const stopReads = useReadStateStore.subscribe((next, previous) => { if (next.groupSync !== previous.groupSync) refresh(); });
    const unsubscribe = useChannelPrefsStore.subscribe((next, previous) => {
      if (Object.entries(next.prefs).some(([key, pref]) => {
        if (!key.startsWith(prefix) || !pref.followed || pref.unfollowed) return false;
        const before = previous.prefs[key];
        return (!before?.followed && !pref.latestMessageAt) || before?.unfollowed;
      })) refresh();
    });
    let previousGroups = this.ctx.groups.get();
    const unsubscribeGroups = this.ctx.groups.subscribe((groups) => {
      if (groups === previousGroups || groups.length === 0) return;
      previousGroups = groups;
      refresh();
    });
    const liveSince = Math.floor(Date.now() / 1000) - 30;
    const stopMentions = startMentionHistory(this.ctx, relay, liveSince, recover);
    this.stopActivity = () => {
      active = false;
      stopMentions();
      if (timer) clearTimeout(timer);
      unsubscribe();
      stopReads();
      unsubscribeGroups();
    };
    const sub = this.ctx.subscribeWatched(
      this.ctx.relays(),
      { kinds: [KIND_GROUP_CHAT_MESSAGE], since: liveSince },
      (ev) => { if (current()) this.ingestPing(relay, ev, 'active'); },
      refresh,
      { affectsRelayAccess: false },
    );
    this.ctx.track(sub);
    refresh();
  }

  /** A kind 9 from the live REQ (`active`) or the watcher (`background`). */
  ingestPing(relay: string, ev: NostrEvent, source: 'active' | 'background'): void {
    if (ev.kind !== KIND_GROUP_CHAT_MESSAGE || expired(expiration(ev))) return;
    const relayKey = normalizeRelayUrl(relay);
    const isActive = relayKey === normalizeRelayUrl(this.ctx.currentRelayUrl.get());
    // The watcher may still hold a relay the user just switched to; the
    // main pool owns it now.
    if (source === 'background' && isActive) return;
    if (source === 'active' && !isActive) return;
    const channelId = getTag(ev, 'h');
    if (!channelId || ev.tags.filter(t => t[0] === 'h').length !== 1) return;
    const owner = this.ctx.session()?.pubKeyHex;
    if (owner && !this.deps.isMuted(ev.pubkey)) {
      const participated = ev.pubkey === owner;
      if (isActive || participated) {
        useChannelPrefsStore.getState().recordActivity(relayKey, channelId, ev.created_at, participated);
      }
    }
    if (isActive) {
      recordMemberActivity(relayKey, ev.pubkey, ev.created_at);
      // A live per-channel stream runs the full ingest (and the same
      // notification): don't race it.
      if (this.deps.hasOwnMessageStream(channelId)) return;
    }
    const moderation = useModerationStore.getState();
    if (this.deps.isMuted(ev.pubkey) || moderation.isMuted(ev.pubkey) || moderation.isBlocked(ev.pubkey)) return;
    const me = this.ctx.session()?.pubKeyHex ?? null;
    if (!me || ev.pubkey === me) return;
    const mentions = extractMentionPubkeysFromMessage(ev.content, ev.tags);
    const replyTo = replyTargetId(ev.tags);
    let parentAuthor: string | null = null;
    if (replyTo) {
      const known = isActive
        ? this.ctx.messagesByGroup.get()[channelId]
        : cacheGet<JsMessage[]>(relayKey, KIND_GROUP_CHAT_MESSAGE, channelId)?.value;
      parentAuthor = known?.find((m) => m.id === replyTo)?.pubkey ?? null;
    }
    const reason = classifyGroupPing({ pubkey: ev.pubkey, tags: ev.tags, mentions, parentAuthor }, me);
    if (isActive && reason) {
      // Use the normal deduplicated ingest so menu highlights and notifications
      // observe the same event even when no per-channel stream is open.
      this.deps.ingestMessage(channelId, ev);
      if (!this.ctx.groups.get().some((group) => group.id === channelId)
          && !this.metadataPending.has(channelId) && this.metadataPending.size < 8) {
        this.metadataPending.add(channelId);
        void this.deps.fetchGroupMetadata(channelId).catch(() => false)
          .finally(() => this.metadataPending.delete(channelId));
      }
      return;
    }
    if (isActive && useReadStateStore.getState().groupSync?.[relayKey] !== 0 && this.ctx.groups.get().some(g => g.id === channelId)) {
      this.deps.ingestMessage(channelId, ev);
      return;
    }
    const channelName = isActive
      ? (this.ctx.groups.get().find((g) => g.id === channelId)?.name ?? null)
      : (cacheGet<{ group: JsGroup }>(relayKey, KIND_GROUP_METADATA, channelId)?.value.group.name ?? null);
    const host = relayKey.replace(/^wss?:\/\//, '');
    const where = isActive
      ? (channelName ? `#${channelName}` : null)
      : (channelName ? `#${channelName} · ${host}` : host);
    this.deliverGroupPing({ relay: relayKey, channelId, ev, reason, watching: false, where });
  }

  /** A kind 9 that may concern the user: card it, and chime unless quiet. Also fed by the messages ingest. */
  deliverGroupPing(opts: GroupPing): void {
    const { relay, channelId, ev, reason, watching, where } = opts;
    const expiresAt = expiration(ev);
    if (expired(expiresAt)) return;
    const me = this.ctx.session()?.pubKeyHex ?? null;
    const moderation = useModerationStore.getState();
    if (!me || ev.pubkey === me || this.deps.isMuted(ev.pubkey) || moderation.isBlocked(ev.pubkey) || moderation.isMuted(ev.pubkey)) return;
    const pref = getChannelPref(relay, channelId);
    const level = notifyLevel(pref);
    if (level === 'nothing') return;
    const quiet = watching || isChannelMuted(pref);
    if (reason) {
      mentionExpiry.track(expiresAt);
      const added = useNotificationsStore.getState().pushMention({
        id: ev.id,
        relay,
        channelId,
        senderPubkey: ev.pubkey,
        expiresAt,
        preview: expiresAt === undefined ? ev.content : '',
        createdAt: ev.created_at * 1000,
        reason,
      });
      if (!added) return;
      this.deps.ensureUserMetadata(ev.pubkey);
      const scope = JSON.stringify([me, normalizeRelayUrl(relay)]);
      if (quiet || ev.created_at * 1000 < Date.now() - 30000 || Date.now() - (this.lastMentionAlert.get(scope) ?? 0) < 3000
        || ev.tags.filter(tag => tag[0] === 'p').length > 12) return;
      for (const [key, time] of this.lastMentionAlert) if (time <= Date.now() - 3000) this.lastMentionAlert.delete(key);
      this.lastMentionAlert.set(scope, Date.now());
      announceIncoming({
        kind: reason,
        target: { relay, channelId, id: ev.id },
        id: ev.id,
        createdAt: ev.created_at * 1000,
        title: groupPingTitle(reason, this.deps.displayNameFor(ev.pubkey), where),
        body: expiration(ev) === undefined ? previewText(ev.content, 140, this.deps.displayNameFor) : '',
      });
      return;
    }
    if (level !== 'all' || pref.unfollowed || quiet || ev.created_at * 1000 < Date.now() - 30000) return;
    announceIncoming({
      kind: 'mention',
      target: { relay, channelId, id: ev.id },
      id: ev.id,
      createdAt: ev.created_at * 1000,
      title: where
        ? translate('common.ping.postedIn', { sender: this.deps.displayNameFor(ev.pubkey), where })
        : this.deps.displayNameFor(ev.pubkey),
      body: expiration(ev) === undefined ? previewText(ev.content, 140, this.deps.displayNameFor) : '',
    });
  }
}
