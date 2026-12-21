'use client';

import type { ReactNode } from 'react';
import { SocialActivityContext } from '@/contexts/notifications/social-activity';
import { useSocialActivity } from '@/hooks/notifications/useSocialActivity';
import { useIsLoggedIn } from '@/hooks/session/useSession';

/** A single signed-in subscription survives tab, community and layout changes. */
export default function SocialActivityProvider({ children }: { children: ReactNode }) {
  const active = useIsLoggedIn();
  const activity = useSocialActivity(active);
  return <SocialActivityContext.Provider value={activity}>{children}</SocialActivityContext.Provider>;
}
