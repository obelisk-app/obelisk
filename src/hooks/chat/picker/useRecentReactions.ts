import { useMemo } from 'react';
import { useReadStateStore } from '@/store/read-state';
import { useChatStore } from '@/store/chat';
import { relayReactions } from '@/schemas/read-state/reaction-history';
import type { RecentEmoji } from '@/services/chat/picker/recent-emojis';

/** Only visible controls subscribe to recent picks. Resolve custom emoji
 * against the active server, never a URL supplied in a read snapshot. */
export function useRecentReactions(owner: string | null, relay: string | null) {
  const history = useReadStateStore(s => owner && relay && useReadStateStore.persist.getOptions().name === `obelisk-read-state:${owner}`
    ? s.reactionHistory : undefined);
  const media = useChatStore(s => s.serverEmojis);
  return useMemo(() => {
    if (!history || !relay) return [];
    return relayReactions(history, relay).flatMap<RecentEmoji>(char => {
      if (!char.startsWith(':')) return [{ char }];
      const name = char.slice(1, -1).toLowerCase();
      return Object.hasOwn(media, name) && media[name] ? [{ char, url: media[name] }] : [];
    });
  }, [history, media, relay]);
}
