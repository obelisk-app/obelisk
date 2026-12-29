'use client';

import { useTranslations } from 'next-intl';
import { useReplyLine } from '@/hooks/social/note/useReplyLine';
import type { ReplyParent } from '@/services/social/feed';
import TextButton from '@/components/ui/buttons/TextButton';
import Button from '@/components/ui/buttons/Button';
import UserAvatar from '@/components/ui/media/UserAvatar';
import Skeleton from '@/components/ui/animations/Skeleton';
import { ReplyIcon } from '@/assets/icons';

/** Short parent above the reply, connected by the two portraits. The excerpt
 * opens the original; the author's name independently opens the profile. */
export default function ReplyLine({
  parent,
  onOpenNote,
  onOpenProfile,
}: {
  parent: ReplyParent;
  onOpenNote?: (id: string) => void;
  onOpenProfile?: (pubkey: string) => void;
}) {
  const t = useTranslations();
  const vm = useReplyLine({ parent, onOpenNote, onOpenProfile });

  return (
    <div className="relative flex min-w-0 gap-3 text-[13px] leading-5 text-lc-muted" data-testid="reply-context" data-no-thread="true">
      <div className="flex w-10 shrink-0 flex-col items-center gap-1" aria-hidden="true">
        {vm.loading ? <Skeleton className="size-7 rounded-full" /> : vm.authorPubkey ? (
          <UserAvatar pubkey={vm.authorPubkey} picture={vm.picture} name={vm.name} size={7} />
        ) : <ReplyIcon size={20} />}
        <span className="mb-1 w-0.5 flex-1 rounded-full bg-lc-white/20" />
      </div>
      <div className="min-w-0 flex-1 pb-3">
        <div className="flex min-h-7 items-center gap-1">
          <span className="shrink-0">{t('social.replyingTo')}</span>
          {vm.canOpenAuthor ? (
            <TextButton tone="plain" className="note-reply-author relative z-10 truncate font-semibold text-lc-white" onClick={vm.openAuthor} data-testid="reply-line-author">
              {vm.name}
            </TextButton>
          ) : (
            <span className="truncate font-semibold text-lc-white" data-testid="reply-line-author">{vm.name}</span>
          )}
        </div>
        {vm.canOpenParent ? (
          <Button variant="bare" className="note-reply-excerpt block w-full rounded-sm text-left text-sm leading-5 text-lc-white/85 after:absolute after:inset-0 hover:text-lc-white"
            onClick={vm.openParent} title={t('social.openParent')} data-testid="reply-line-open-parent"
          >
            <span className="line-clamp-2 [overflow-wrap:anywhere]">{vm.preview}</span>
          </Button>
        ) : onOpenNote && vm.loading ? (
          <Skeleton className="my-1 h-3 w-2/3 rounded" />
        ) : onOpenNote && (
          <div className="flex flex-wrap items-center gap-x-2">
            {t('social.postUnavailable')}
            {vm.retry && <TextButton className="min-h-9 font-medium" onClick={vm.openParent} data-testid="reply-line-retry">{t('common.retry')}</TextButton>}
          </div>
        )}
      </div>
    </div>
  );
}
