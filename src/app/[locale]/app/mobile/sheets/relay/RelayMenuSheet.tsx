'use client';

import { shortHost } from '@/utils/relay-url/url-host';
import { type JsGroup } from '@/services/nostr-bridge';
import { type ChannelLayout } from '@/services/relay/channel-layout';
import { type RelayBranding } from '@/services/relay/relay-branding';
import { type RelayEmojiSet } from '@/services/relay/relay-emojis';
import { type RelayRoles } from '@/services/relay/relay-roles';
import { useTranslations } from 'next-intl';
import { useRelayMenuSheet } from '@/hooks/shell/mobile/sheets/relay/useRelayMenuSheet';
import { avatarStyle } from '@/utils/shell/mobile/avatar-style';
import Sheet from '@/components/ui/overlays/Sheet';
import SheetHeader from '@/components/ui/overlays/SheetHeader';
import RemoteImage from '@/components/ui/media/RemoteImage';
import { RelayMenuRow } from './RelayMenuRow';
import { RelayMenuAdminRows } from './RelayMenuAdminRows';
import { RelayMenuPanels } from './RelayMenuPanels';
import { CompassIcon, CopyIcon, HashIcon, LogOutIcon, ShareIcon, UserPlusIcon } from '@/assets/icons';

/**
 * The phone relay menu: invite, share, copy the URL and leave, plus the
 * operator's panels. Actions are `useRelayMenuSheet`; the rows, the admin
 * section and the stacked panels are their own components.
 */
export function RelayMenuSheet({
  close,
  onAdd,
  relayUrl,
  label,
  iconUrl,
  isAdmin = false,
  canManageLayout = isAdmin,
  branding,
  emojiSet,
  roles,
  layout,
  rootChannels,
}: {
  close: () => void;
  onAdd?: () => void;
  relayUrl: string;
  label: string;
  iconUrl?: string | null;
  isAdmin?: boolean;
  canManageLayout?: boolean;
  branding?: RelayBranding;
  emojiSet?: RelayEmojiSet;
  roles?: RelayRoles;
  layout?: ChannelLayout;
  rootChannels?: ReadonlyArray<JsGroup>;
}) {
  const t = useTranslations();
  const vm = useRelayMenuSheet({ relayUrl, label, close });

  return (
    <Sheet onClose={close} screen="relay-menu" label={label} maxHeight="88%" stacked={(
      <RelayMenuPanels
        panel={(vm.adminPanel === 'categories' ? canManageLayout : isAdmin) ? vm.adminPanel : null}
        close={vm.closePanel}
        relayUrl={relayUrl}
        relays={vm.relays}
        branding={branding}
        emojiSet={emojiSet}
        roles={roles}
        layout={layout}
        rootChannels={rootChannels}
      />
    )}>
      <SheetHeader
        variant="identity"
        onClose={close}
        media={
          <div className="space-icon" style={{ width: 44, height: 44, ...(iconUrl ? {} : avatarStyle(relayUrl)) }}>
            {iconUrl ? <RemoteImage src={iconUrl} alt="" /> : shortHost(relayUrl).slice(0, 1).toUpperCase()}
          </div>
        }
        title={label}
        subtitle={shortHost(relayUrl)}
      />
      <div className="server-sheet-body space-y-4">
        <div className="preference-group">
        {onAdd && <RelayMenuRow icon={<CompassIcon size={20} />} rowLabel={t('shell.rail.addRelay')}
          onClick={onAdd} />}
        <RelayMenuRow
          icon={<UserPlusIcon size={20} strokeWidth={1.5} />}
          rowLabel={vm.canMint ? t('mobile.space.invite') : t('mobile.space.shareRelayLink')}
          hint={vm.busy === 'invite' ? '…' : vm.canMint ? t('mobile.space.inviteHint') : t('mobile.space.copyLinkHint')}
          onClick={vm.invite}
        />
        <RelayMenuRow
          icon={<ShareIcon size={20} strokeWidth={1.5} />}
          rowLabel={t('mobile.space.share')}
          hint={vm.busy === 'share' ? '…' : undefined}
          onClick={vm.share}
        />
        <RelayMenuRow
          icon={<CopyIcon size={20} strokeWidth={1.5} />}
          rowLabel={t('mobile.space.copyUrl')}
          onClick={vm.copyUrl}
        />
        </div>
        {isAdmin && <RelayMenuAdminRows onOpen={vm.openPanel} canManageLayout={canManageLayout} />}
        {!isAdmin && canManageLayout && <RelayMenuRow icon={<HashIcon size={20} />} rowLabel={t('mobile.layout.title')} hint={t('mobile.space.layoutHint')} onClick={() => vm.openPanel('categories')} />}
        <RelayMenuRow
          icon={<LogOutIcon size={20} strokeWidth={1.5} />}
          rowLabel={t('mobile.space.leave')}
          hint={vm.busy === 'leave' ? '…' : undefined}
          danger
          onClick={vm.leave}
        />
      </div>

    </Sheet>
  );
}
