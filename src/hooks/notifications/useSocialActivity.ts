import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { watchPullToRefresh } from '@/services/social/feed-scroll';
import type { Event as NostrEvent } from 'nostr-tools';
import { useMyPubkey, useSessionGeneration } from '@/hooks/session/useSession';
import { usePreferences } from '@/hooks/preferences/usePreferences';
import { useModerationStore } from '@/store/moderation';
import { useNotificationsStore } from '@/store/notifications';
import { activityFor, groupActivity, publicRoutes } from '@/utils/social/activity';
import { ACTIVITY_KINDS } from '@/constants/social/activity';
import { KIND_RELAY_LIST } from '@/constants/nostr/nip-kinds';
import { querySocial, subscribeSocial } from '@/services/social/pool';

export function useSocialActivity(enabled = true) {
  const key = useMyPubkey();
  const owner = enabled ? key : null;
  const generation = useSessionGeneration();
  const relays = usePreferences().socialRelays;
  const scope = JSON.stringify([owner, relays, generation]);
  const muted = useModerationStore(s => s.mutedPubkeys);
  const blocked = useModerationStore(s => s.blockedPubkeys);
  const seen = useNotificationsStore(s => s.socialSeen);
  const mark = useNotificationsStore(s => s.markSocialSeen);
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<{ scope: string; events: NostrEvent[]; failed: boolean }>();
  const last = useRef(0);
  const retry = useCallback(() => { setState(undefined); setAttempt(n => n + 1); }, []);
  const scroll = useCallback((node: HTMLDivElement | null) => {
    if (node) return watchPullToRefresh(node, retry, last);
  }, [retry]);
  useEffect(() => {
    if (!owner || !relays.length) return;
    let closed = false;
    const controller = new AbortController();
    let release: (() => void) | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const events = new Map<string, NostrEvent>();
    const publish = (failed = false) => {
      if (closed) return;
      clearTimeout(timer); timer = undefined;
      setState({ scope, events: [...events.values()], failed });
    };
    async function start(account: string) {
      const lists = await querySocial([{ kinds: [KIND_RELAY_LIST], authors: [account], limit: 1 }], { relays, timeoutMs: 2500, read: { signal: controller.signal } }).catch(() => []);
      if (closed) return;
      const inboxes = publicRoutes(account, relays, lists.filter(e => e.created_at <= Date.now()/1000 + 60), 'read');
      let answered = false;
      const stop = subscribeSocial([{ kinds: ACTIVITY_KINDS, '#p': [account], limit: 100 }], event => {
        if (closed || event.created_at > Date.now()/1000 + 60 || events.has(event.id) || !activityFor(account, [event], new Set()).length) return;
        events.set(event.id, event);
        if (events.size > 300) {
          const oldest = [...events.values()].reduce((a,b) => a.created_at < b.created_at || (a.created_at === b.created_at && a.id > b.id) ? a : b);
          events.delete(oldest.id);
        }
        timer ??= setTimeout(() => publish(), 100);
      }, { relays: inboxes, onEose: () => { answered = true; publish(); } });
      const deadline = setTimeout(() => { if (!answered) publish(!events.size); }, 8000);
      release = () => { clearTimeout(deadline); stop(); };
    }
    void start(owner).catch(() => publish(true));
    return () => { closed = true; controller.abort(); clearTimeout(timer); release?.(); };
  }, [scope, owner, relays, attempt]);
  const items = useMemo(() => owner && state?.scope === scope
    ? activityFor(owner, state.events, new Set([...muted, ...blocked])) : [], [owner, scope, state, muted, blocked]);
  const groups = useMemo(() => groupActivity(items, seen), [items, seen]);
  const unread = groups.filter(group => !group.read).length;
  return { scope, items, groups, unread, mark, loading: !!owner && !!relays.length && state?.scope !== scope,
    failed: state?.scope === scope && state.failed, retry, scroll };
}
