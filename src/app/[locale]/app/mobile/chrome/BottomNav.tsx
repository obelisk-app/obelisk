'use client';

import Button from '@/components/ui/buttons/Button';
import { type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import HintDot from '@/components/hints/HintDot';
import { type ScreenName, type NavState } from '@/utils/shell/mobile/url-state';
import { activeTabFor, badgeLabel } from '@/utils/shell/mobile/bottom-nav';
import { NAV_HINT_ANCHOR, NAV_HINT_ID } from '@/constants/shell/mobile';
import { GlobeIcon, GridIcon, SendIcon, UserIcon } from '@/assets/icons';

interface NavTab { id: ScreenName; icon: ReactNode; label: string; badge?: number }

const NAV_ICONS = {
  servers: (
    <GridIcon size={null} />
  ),
  feed: (
    <GlobeIcon size={null} />
  ),
  dms: (
    <SendIcon size={null} />
  ),
  you: (
    <UserIcon size={null} />
  ),
};

export function BottomNav({
  nav,
  onTabPress,
  dmBadge,
  serverBadge,
}: {
  nav: NavState;
  onTabPress: (target: ScreenName) => void;
  dmBadge?: number;
  serverBadge?: number;
}) {
  const translate = useTranslations();
  const tabs: NavTab[] = [
    { id: 'server', icon: NAV_ICONS.servers, label: translate('mobile.nav.servers'), badge: serverBadge },
    { id: 'dms-list', icon: NAV_ICONS.dms, label: translate('mobile.nav.dms'), badge: dmBadge },
    { id: 'feed', icon: NAV_ICONS.feed, label: translate('social.feed') },
    { id: 'settings-profile', icon: NAV_ICONS.you, label: translate('settings.you') },
  ];
  const activeTab = activeTabFor(nav);
  return (
    <nav className="bottom-nav">
      {tabs.map((t) => (
        <Button
          variant="bare"
          key={t.id}
          className={`nav-item ${activeTab === t.id ? 'active' : ''}`}
          onClick={() => onTabPress(t.id)}
          aria-label={t.label}
          aria-current={activeTab === t.id ? 'page' : undefined}
          aria-description={t.badge ? translate('shell.desktop.channels.unread', { count: t.badge }) : undefined}
          // Anchors the first-run hint for that screen, and carries its dot
          // until the screen has been visited or the hint dismissed.
          data-tour={NAV_HINT_ANCHOR[t.id]}
        >
          <span className="nav-symbol" aria-hidden="true">
            {t.icon}
            {badgeLabel(t.badge) ? <span className="nav-badge">{badgeLabel(t.badge)}</span>
              : NAV_HINT_ID[t.id] && <HintDot hintId={NAV_HINT_ID[t.id] as string} />}
          </span>
          <span>{t.label}</span>
        </Button>
      ))}
    </nav>
  );
}
