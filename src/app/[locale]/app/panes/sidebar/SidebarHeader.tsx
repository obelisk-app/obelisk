'use client';

import type { RelayBranding } from '@/services/relay/relay-branding';
import { shortHost } from '@/utils/relay-url/url-host';
import { useTranslations } from 'next-intl';
import Button from '@/components/ui/buttons/Button';
import RemoteImage from '@/components/ui/media/RemoteImage';
import { useRelayAccess } from '@/services/nostr-bridge';
import { useMyLoginMethod } from '@/hooks/session/useSession';
import { accessDotClass } from '@/utils/relay/relay-status-pill';
import { relayStatus, connectionLabel } from '@/utils/relay/relay-status';
import { GearIcon } from '@/assets/icons';
import { RelayHorizon } from '@/assets/illustrations/relay/RelayHorizon';
import { useRelayInfo } from '@/hooks/relay/info/useRelayInfo';
import { colorFor, letterFor } from '@/utils/relay-url/relay-tile-style';
import { useState } from 'react';

type Props = {
  relay: string;
  conn: string;
  branding: RelayBranding;
  isRelayOperator: boolean;
  onOpenSettings: () => void;
};

/** The relay's banner, icon and name over the channel list, with the connection dot and the operator's gear. */
export function SidebarHeader({
  relay, conn, branding, isRelayOperator, onOpenSettings,
}: Props) {
  const t = useTranslations();
  const { info } = useRelayInfo(relay);
  const host = shortHost(relay);
  const accent = colorFor(host);
  const icon = branding.icon?.trim() || info?.icon?.trim();
  const [failedIcon, setFailedIcon] = useState<string>();
  const [failedBanner, setFailedBanner] = useState<string>();
  const access = useRelayAccess(relay);
  const loginMethod = useMyLoginMethod();
  const status = relayStatus(conn, access, loginMethod, shortHost(relay), t);
  const label = status?.label ?? connectionLabel(conn, t);
  return (
    <div
      className="group relative shrink-0 border-b border-transparent shadow-sm transition-colors hover:border-lc-border"
      data-testid="sidebar-header"
    >
      <RelayHorizon accent={accent} />
      {branding.banner && branding.banner !== failedBanner && (
        <RemoteImage
          onError={() => setFailedBanner(branding.banner)}
          src={branding.banner}
          alt=""
          aria-hidden
          className="absolute inset-0 h-full w-full object-cover"
        />
      )}
      <div aria-hidden className="absolute inset-0 bg-gradient-to-br from-lc-black/90 via-lc-black/60 to-transparent" />
      <div className="relative flex h-14 items-center gap-3 overflow-hidden px-4">
        {icon && icon !== failedIcon ? (
          <RemoteImage
            src={icon}
            onError={() => setFailedIcon(icon)}
            alt=""
            className="h-9 w-9 shrink-0 rounded-lg border border-lc-border bg-lc-black object-cover"
          />
        ) : (
          <span aria-hidden style={{ backgroundColor: accent }} className="grid h-9 w-9 shrink-0 place-items-center rounded-lg font-bold text-lc-white">{letterFor(host)}</span>
        )}
        <div className="min-w-0 flex-1 truncate text-base font-bold text-lc-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)]">
          {branding.name?.trim() || info?.name?.trim() || host}
        </div>
        <span
          title={label}
          aria-label={label}
          className={
            'inline-block h-2.5 w-2.5 shrink-0 rounded-full ' +
            (conn === 'Connected' ? accessDotClass(access) : conn === 'Connecting' ? 'bg-yellow-500' : 'bg-red-500')
          }
        />
        {isRelayOperator && (
          <Button
            variant="ghost"
            size="icon"
            onClick={onOpenSettings}
            title={t('shell.desktop.server.settings')}
            aria-label={t('shell.desktop.server.settings')}
            className="shrink-0"
          >
            <GearIcon strokeWidth={2} />
          </Button>
        )}
      </div>
      <div className="relative h-24 px-4">
        <div className="line-clamp-3 max-w-[72%] break-words text-xs text-lc-white drop-shadow-md">
          {branding.description?.trim() || info?.description?.trim() || (branding.name || info?.name ? host : label)}
        </div>
      </div>
    </div>
  );
}
