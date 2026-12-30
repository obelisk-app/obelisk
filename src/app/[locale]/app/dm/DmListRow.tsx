'use client';

import Button from '@/components/ui/buttons/Button';
import type { JsDirectMessage } from '@/services/nostr-bridge';
import { useDmListRow } from '@/hooks/shell/dm/useDmListRow';
import UserAvatar from '@/components/ui/media/UserAvatar';
import Text from '@/components/ui/layout/Text';
import { useLocale, useTranslations } from 'next-intl';
import { relativeTime } from '@/utils/format/relative-time';

/** One conversation in the desktop DM list: avatar, name, unread count and the last message. */
export function DmListRow({
  pubkey,
  last,
  latestAt,
  youPrefix,
  active,
  searching,
  onClick,
}: {
  pubkey: string;
  last: JsDirectMessage | undefined;
  latestAt: number;
  youPrefix: string;
  active: boolean;
  searching?: boolean;
  onClick: () => void;
}) {
  const row = useDmListRow(pubkey, last, youPrefix);
  const locale = useLocale();
  const t = useTranslations();
  return (
    <Button
      variant="bare"
      onClick={onClick}
      aria-current={active ? 'true' : undefined}
      className={
        'flex w-full items-center gap-2.5 px-3 py-2.5 text-left transition-colors ' +
        (active ? 'bg-lc-green/10 shadow-[inset_3px_0_var(--obelisk-accent)]' : 'hover:bg-lc-border/40')
      }
    >
      <UserAvatar pubkey={pubkey} size={10} picture={row.picture} name={row.name} initials="two" />
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <span
            className={
              'truncate text-sm ' +
              (row.unread ? 'font-bold text-lc-white' : 'font-medium text-lc-white')
            }
          >
            {row.name}
          </span>
          {latestAt > 0 && <span className="shrink-0 text-[11px] text-lc-muted">{relativeTime(latestAt, t, locale)}</span>}
        </div>
        {searching && row.nip05 && <Text as="p" className="truncate text-xs text-lc-green">{row.nip05}</Text>}
        <div className="flex items-center justify-between gap-2">
          <Text as="p" className={'truncate text-xs ' + (row.unread ? 'text-lc-white' : 'text-lc-muted')}>
            {row.preview}
          </Text>
          {row.unread && (
            <span className="shrink-0 rounded-full bg-lc-green px-1.5 py-px text-[10px] font-bold text-lc-black">
              {row.unreadLabel}
            </span>
          )}
        </div>
      </div>
    </Button>
  );
}
