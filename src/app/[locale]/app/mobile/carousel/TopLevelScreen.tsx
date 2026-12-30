'use client';

import FeedScreen from '@/components/social/FeedScreen';
import type { MobileScreenProps } from '@/hooks/shell/mobile/nav/usePhoneShell';
import type { ScreenName } from '@/utils/shell/mobile/url-state';
import { DmsListScreen } from '../screens/dm/DmsListScreen';
import { MobileDmOptInScreen } from '../screens/dm/MobileDmOptInScreen';
import { ServerScreen } from '../screens/server/ServerScreen';
import { SettingsProfileScreen } from '../screens/settings/SettingsProfileScreen';

/**
 * One of the persistent top-level tabs the drag carousel keeps mounted. A
 * sub-screen has no slot of its own (it falls back to its NAV_ORDER parent),
 * so it renders nothing here.
 */
export function TopLevelScreen({ screen, p, active }: { screen: ScreenName; p: MobileScreenProps; active: boolean }) {
  switch (screen) {
    case 'server':
      return <ServerScreen go={p.go} selectGroup={p.selectGroup} backgroundPings={p.backgroundPings} />;
    case 'feed':
      return <FeedScreen mobile onOpenProfile={p.exploreProfile} />;
    case 'dms-list':
      return p.dmOptInEnabled
        ? <DmsListScreen go={p.go} selectPeer={p.selectPeer} myFollows={p.myFollows} active={active} />
        : <MobileDmOptInScreen onSecondary={() => p.go('server')} />;
    case 'settings-profile':
      return <SettingsProfileScreen go={p.go} onOpenProfile={p.exploreProfile} />;
    default:
      return null;
  }
}
