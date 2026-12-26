'use client';

import { useTranslations } from 'next-intl';
import { rowCount } from '@/utils/shell/mobile/channel-row';

/** A channel row's trailing marks: muted, unread count, mentions-or-replies pill. */
export function ChannelRowCounts({ muted, unread, mentionsOrReplies, pendingCount }: {
  muted: boolean; unread: number; mentionsOrReplies: number; pendingCount: boolean;
}) {
  const t = useTranslations();
  return (
    <>
      {muted && <span aria-label={t('mobile.channel.muted')} title={t('mobile.channel.muted')} style={{ fontSize: 11 }}>🔕</span>}
      {unread > 0 && <span className="ch-meta" aria-label={t('shell.desktop.channels.unread', { count: unread })}>{rowCount(unread)}</span>}
      {mentionsOrReplies > 0 && (
        <span className="mention-pill" aria-busy={pendingCount}
          aria-label={pendingCount ? t('settings.preferences.notifications.reads.syncing') : t('mobile.channel.mentionsOrReplies', { count: mentionsOrReplies })}>
          <span aria-hidden="true">@</span>{!pendingCount && rowCount(mentionsOrReplies)}
        </span>
      )}
    </>
  );
}
