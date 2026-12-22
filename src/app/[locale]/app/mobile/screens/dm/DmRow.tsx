'use client';

import Button from '@/components/ui/buttons/Button';
import { avatarInitials } from '@/utils/identity/display-name';
import { useDmListRow } from '@/hooks/shell/dm/useDmListRow';
import { relativeTime } from '@/utils/format/relative-time';
import { type JsDirectMessage } from '@/services/nostr-bridge';
import { useLocale, useTranslations } from 'next-intl';
import { avatarStyle } from '@/utils/shell/mobile/avatar-style';
import RemoteImage from '@/components/ui/media/RemoteImage';
import { hideBrokenImage } from '@/utils/media/remote/hide-broken-image';
import { LockIcon } from '@/assets/icons';

/** One conversation in the phone DM list. */
export function DmRow({
  peer,
  latest,
  latestAt,
  youPrefix,
  onClick,
}: {
  peer: string;
  latest?: JsDirectMessage;
  latestAt: number;
  youPrefix: string;
  onClick: () => void;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const row = useDmListRow(peer, latest, youPrefix);
  return (
    <Button variant="bare" className={`dm-row ${row.unread ? 'unread' : ''}`} onClick={onClick}>
      <div className="dm-ava-list relative" style={avatarStyle(peer)} aria-hidden="true">
        {avatarInitials(row.name, peer)}
        {row.picture && <RemoteImage key={row.picture} src={row.picture} alt="" className="absolute inset-0" onError={hideBrokenImage} />}
      </div>
      <div className="dm-meta">
        <div className="dm-row-top">
          <span className="dm-name">{row.name}</span>
          {latestAt > 0 && <span className="dm-time">{relativeTime(latestAt, t, locale)}</span>}
        </div>
        <div className="dm-preview">
          <LockIcon size={null} strokeWidth={2} className="lock" />
          {row.preview}
        </div>
      </div>
      {row.unread && <span className="dm-unread-count">{row.unreadLabel}</span>}
    </Button>
  );
}
