'use client';

import RelayDeckPicker from '@/components/relay/RelayDeckPicker';
import Button from '@/components/ui/buttons/Button';
import { useTranslations } from 'next-intl';
import MobileRelayStatus from '@/components/relay/MobileRelayStatus';
import RemoteImage from '@/components/ui/media/RemoteImage';
import { useMobileServerBanner } from '@/hooks/shell/mobile/rail/useMobileServerBanner';
import { avatarStyle } from '@/utils/shell/mobile/avatar-style';
import { BellIcon, MenuIcon, PlusIcon, SearchIcon } from '@/assets/icons';
import HintDot from '@/components/hints/HintDot';
import { useNotificationBadgeCount } from '@/hooks/notifications/useNotificationSelectors';
import { useSocialUnread } from '@/hooks/notifications/useInboxActivity';
import Heading from '@/components/ui/layout/Heading';
import { RelayHorizon } from '@/assets/illustrations/relay/RelayHorizon';
import { colorFor } from '@/utils/relay-url/relay-tile-style';
import { shortHost } from '@/utils/relay-url/url-host';

/**
 * The active relay's banner above the phone's channel list: its banner
 * image, icon and name, with the combined relay and signing
 * status and the search, create-channel and space-menu buttons.
 */
export function MobileServerBanner({
  label,
  relays = [],
  onSelectRelay,
  onAddRelay,
  relayUrl,
  iconUrl,
  bannerUrl,
  onSearch,
  onInbox,
  backgroundPings,
  onCreateChannel,
  onOpenMenu,
}: {
  label: string;
  relays?: readonly string[];
  onSelectRelay?: (url: string) => void;
  onAddRelay?: () => void;
  relayUrl: string | null;
  iconUrl?: string | null;
  bannerUrl?: string | null;
  onSearch: () => void;
  onInbox?: () => void;
  backgroundPings?: number;
  onCreateChannel: () => void;
  onOpenMenu: () => void;
}) {
  const t = useTranslations();
  const vm = useMobileServerBanner(relayUrl);
  const unread = useNotificationBadgeCount(relayUrl) + useSocialUnread();
  return (
    <header className="server-banner" data-testid="mobile-server-banner">
      <RelayHorizon accent={colorFor(relayUrl ? shortHost(relayUrl) : label)} />
      {bannerUrl && (
        <RemoteImage className="server-banner-img" src={bannerUrl} alt="" aria-hidden="true" />
      )}
      <div className="server-banner-shade" aria-hidden="true" />
      <div className="server-banner-actions">
        <MobileRelayStatus relays={vm.socialRelays} activeRelay={relayUrl} onOpenSettings={vm.openRelaySettings} />
        {onInbox && (
          <Button variant="mobileIcon" className="action-inbox" aria-label={t('shell.inbox.title')}
            aria-description={unread ? t('shell.inbox.unread', { count: unread }) : undefined} onClick={onInbox}>
            <BellIcon size={20} />
            {unread > 0 ? <span className="activity-dot" aria-hidden="true" /> : <HintDot hintId="inbox" />}
          </Button>
        )}
        <Button variant="mobileIcon" className="action-search" aria-label={t('mobile.header.search')} onClick={onSearch}>
          <SearchIcon size={20} strokeWidth={2} />
        </Button>
        <Button
          variant="mobileIcon"
          className="action-create"
          aria-label={t('mobile.header.createChannel')}
          data-testid="mobile-create-channel-btn"
          onClick={onCreateChannel}
        >
          <PlusIcon size={20} />
        </Button>
        <Button variant="mobileIcon" className="action-menu" aria-label={t('mobile.header.spaceMenu')} onClick={onOpenMenu}>
          <MenuIcon size={20} strokeWidth={2} />
        </Button>
      </div>
      <div className="server-banner-meta">
        <div className="server-banner-icon" style={iconUrl ? undefined : avatarStyle(relayUrl || label)}>
          {iconUrl ? (
            <RemoteImage src={iconUrl} alt="" />
          ) : (
            vm.iconFallback
          )}
        </div>
        <div className="server-banner-copy">
          <Heading as="h2">
            <RelayDeckPicker relays={relays} activeRelay={relayUrl} backgroundPings={backgroundPings} onSelect={(url) => onSelectRelay?.(url)} onAdd={onAddRelay}>
              {label}
            </RelayDeckPicker>
          </Heading>

        </div>
      </div>
    </header>
  );
}
