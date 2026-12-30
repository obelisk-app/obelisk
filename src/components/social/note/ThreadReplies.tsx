'use client';

import { useTranslations } from 'next-intl';
import type { useThreadReplies } from '@/hooks/social/note/useThreadReplies';
import TextButton from '@/components/ui/buttons/TextButton';
import SegmentedControl from '@/components/ui/forms/SegmentedControl';
import Skeleton from '@/components/ui/animations/Skeleton';
import Text from '@/components/ui/layout/Text';
import NoteCard from './NoteCard';

/** Comments below a note or article. Keep successful pages visible on retry. */
export default function ThreadReplies({ vm, onOpenProfile, onOpenNote }: {
  vm: ReturnType<typeof useThreadReplies>;
  onOpenProfile?: (pubkey: string) => void;
  onOpenNote?: (id: string) => void;
}) {
  const t = useTranslations();
  return (
    <section aria-label={t('social.profileFeed.replies')} data-testid="thread-replies">
      {!!vm.rows.length && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-lc-border px-5 py-3">
          <Text size="sm" weight="semibold">{t('social.profileFeed.replies')} · {vm.replies.length}</Text>
          {vm.replies.length > 1 && <SegmentedControl
            aria-label={t('social.sortBy')}
            options={[
              { value: 'recent', label: t('social.sort.recent'), testId: 'thread-recent' },
              { value: 'oldest', label: t('social.sort.oldest'), testId: 'thread-oldest' },
            ]}
            value={vm.order} onChange={vm.changeOrder}
          />}
        </div>
      )}
      <div className="divide-y divide-lc-border">
        {vm.rows.map(row => (
          <div key={row.note.id} data-thread-depth={row.depth}
            className={row.depth === 2 ? 'ml-6 border-l-2 border-lc-green/30 sm:ml-12'
              : row.depth === 1 ? 'ml-3 border-l-2 border-lc-green/30 sm:ml-6' : undefined}>
            <NoteCard note={row.note} visibleParentId={row.parent} onOpenProfile={onOpenProfile}
              onOpenNote={onOpenNote} onDeleted={vm.removeReply} />
            {row.children > 0 && row.depth < 2 && (
              <TextButton className="-mt-3 min-h-11 px-5 text-[13px] font-semibold" aria-expanded={row.expanded}
                onClick={() => vm.toggle(row.note.id)} data-testid="thread-branch">
                {row.expanded ? t('social.collapseReplies') : t('social.showReplies', { count: row.children })}
              </TextButton>
            )}
            {row.children > 0 && row.depth === 2 && onOpenNote && (
              <TextButton className="-mt-3 min-h-11 px-5 text-[13px] font-semibold"
                onClick={() => onOpenNote(row.note.id)}>{t('social.continueThread')}</TextButton>
            )}
          </div>
        ))}
      </div>
      <div className="px-5 py-4 text-center" role="status">
        {vm.busy && <Skeleton className="h-12 rounded-xl" aria-label={t('common.loading')} data-testid="replies-loading" />}
        {vm.empty && <Text as="p" variant="caption">{t('social.noReplies')}</Text>}
        {vm.offline && <Text as="p" variant="muted">{t('social.repliesOffline')}</Text>}
        {vm.limited && <Text as="p" variant="muted">{t('social.replyLimit')}</Text>}
        {vm.retry && <>
          <Text as="p" variant="muted">{t('social.repliesPartial')}</Text>
          <TextButton className="min-h-11 px-3 text-sm" onClick={vm.retryRead} data-testid="replies-retry">{t('common.retry')}</TextButton>
        </>}
        {vm.more && <TextButton className="min-h-11 px-3 text-sm" onClick={vm.loadMore} data-testid="replies-more">{t('social.loadMore')}</TextButton>}
      </div>
    </section>
  );
}
