import { useRef } from 'react';
import { useDmInbox } from '@/hooks/chat/dm/lists/useDmInbox';
import { useScreenScrollMemo } from '@/hooks/shell/mobile/carousel/useScreenScrollMemo';

/**
 * The phone DM list: conversations newest first, split into people you
 * follow and everyone else, with the tab's scroll position remembered. Each
 * row reads its own unread count from the persisted read-state cursor.
 */
export function useDmsListScreen(myFollows: ReadonlyArray<string>, active = true) {
  const { activeTab: tab, visible: shown, ...inbox } = useDmInbox(myFollows, active);
  const listRef = useRef<HTMLDivElement>(null);
  useScreenScrollMemo(`dms-list:${inbox.owner}:${inbox.searching ? 'search' : tab}`, listRef);
  return { ...inbox, tab, shown, listRef };
}
