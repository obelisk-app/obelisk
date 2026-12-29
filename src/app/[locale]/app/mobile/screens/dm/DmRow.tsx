'use client';

import Button from '@/components/ui/buttons/Button';
import { avatarInitials } from '@/utils/identity/display-name';
import { useDmListRow } from '@/hooks/shell/dm/useDmListRow';
import { relativeTime } from '@/utils/format/relative-time';
import { type JsDirectMessage } from '@/services/nostr-bridge';
import { useLocale, useTranslations } from 'next-intl';
import { avatarStyle } from '@/utils/shell/mobile/avatar-style';
import RemoteImage from '@/components/ui/media/RemoteImage';
import { useAvatarImage } from '@/hooks/identity/useAvatarImage';
import { LockIcon } from '@/assets/icons';

/** One conversation in the phone DM list. */
export function DmRow({
  peer,
  latest,
  latestAt,
  searching,
  youPrefix,
  onClick,
}: {
  peer: string;
  latest?: JsDirectMessage;
  latestAt: number;
  searching?: boolean;
  youPrefix: string;
  onClick: () => void;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const row = useDmListRow(peer, latest, youPrefix);
  const image = useAvatarImage(row.picture);
  return (
    <Button variant="bare" className={`dm-row ${row.unread ? 'unread' : ''}`} onClick={onClick}>
      <div className="dm-ava-list relative" style={avatarStyle(peer)} aria-hidden="true">
        {avatarInitials(row.name, peer)}
        {image.src && <RemoteImage key={image.src} src={image.src} alt="" className="absolute inset-0" onError={image.onError} />}
      </div>
      <div className="dm-meta">
        <div className="dm-row-top">
          <span className="dm-name">{row.name}</span>
          {latestAt > 0 && <span className="dm-time">{relativeTime(latestAt, t, locale)}</span>}
        </div>
        {searching && row.nip05 && <div className="dm-preview">{row.nip05}</div>}
        <div className="dm-preview">
          <LockIcon size={null} strokeWidth={2} className="lock" />
          {row.preview}
        </div>
      </div>
      {row.unread && <span className="dm-unread-count">{row.unreadLabel}</span>}
    </Button>
  );
}
