import { useContext, useState } from 'react';
import { SocialActivityContext } from '@/contexts/notifications/social-activity';
import { useSocialActivity } from './useSocialActivity';

/** A standalone inbox can also be mounted outside the app layout. */
export function useInboxActivity() {
  const shared = useContext(SocialActivityContext);
  const local = useSocialActivity(!shared);
  const activity = shared ?? local;
  const [opened, setOpened] = useState<{ scope: string; ids: string[] }>();
  const ids = opened?.scope === activity.scope ? opened.ids : [];
  const setTarget = (note?: string) => setOpened({ scope: activity.scope, ids: note ? [...ids, note] : ids.slice(0, -1) });
  const openSocial = (eventIds: string[], note: string) => { activity.mark(eventIds); setTarget(note); };
  return { activity, target: ids.at(-1), depth: ids.length, setTarget, openSocial, resetTarget: () => setOpened(undefined) };
}

export function useSocialUnread() {
  return useContext(SocialActivityContext)?.unread ?? 0;
}
