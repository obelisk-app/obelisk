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
  const name = branding.name?.trim() || info?.name?.trim() || host;
  const description = branding.description?.trim() || info?.description?.trim() || (branding.name || info?.name ? host : label);
  return (
    <div
      className="relative flex min-h-[9.5rem] shrink-0 flex-col justify-between overflow-hidden border-b border-lc-border"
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
      <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-lc-black/95 via-lc-black/75 to-lc-black/45" />
      <div className="relative flex items-center gap-2.5 px-3 pt-3">
        <div className="relative shrink-0">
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
        <span
          title={label}
          aria-label={label}
          className={
            'absolute -bottom-0.5 -right-0.5 size-2.5 rounded-full ring-2 ring-lc-black ' +
            (conn === 'Connected' ? accessDotClass(access) : conn === 'Connecting' ? 'bg-yellow-500' : 'bg-red-500')
          }
        />
        </div>
        <div title={name} className="min-w-0 flex-1 break-words text-sm font-bold leading-[18px] text-lc-white line-clamp-2">
          {name}
        </div>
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
      <div className="relative px-3 pb-3 pt-2.5">
        <div title={description} className="line-clamp-3 break-words text-xs leading-[18px] text-lc-white/80">{description}</div>
      </div>
    </div>
  );
}
