'use client';

import { useTranslations } from 'next-intl';
import { BookmarkIcon } from '@/assets/icons';
import Button from '@/components/ui/buttons/Button';
import IconButton from '@/components/ui/buttons/IconButton';
import Container from '@/components/ui/layout/Container';
import Text from '@/components/ui/layout/Text';
import { useSavedPosts } from '@/hooks/social/feed/useSavedPosts';
import InlineReader from '../article/InlineReader';

export default function SavedPosts({ onBack, onOpen }: { onBack: () => void; onOpen: (id: string) => void }) {
  const t = useTranslations();
  const vm = useSavedPosts();
  return (
    <InlineReader title={t('social.savedPosts')} onBack={onBack} hostOwnsHistory testId="saved-posts">
      <Container width="2xl" className="divide-y divide-lc-border px-4 pb-24">
        <Text as="p" variant="muted" className="py-4">{t('social.savedHint')}</Text>
        {vm.rows.length === 0 && <Text as="p" className="py-6">{t('social.savedEmpty')}</Text>}
        {vm.rows.map(row => (
          <div key={row.id} className="flex items-center gap-2">
            <Button variant="bare" className="min-w-0 flex-1 rounded-xl px-2 py-4 text-left hover:bg-white/5" onClick={() => onOpen(row.id)} data-testid="saved-open">
              <span className="flex items-baseline gap-2 text-xs text-lc-muted"><bdi className="truncate font-semibold text-lc-white">{row.name}</bdi><span className="shrink-0">{row.date}</span></span>
              <span className="mt-1 line-clamp-3 text-[15px] font-medium break-words text-lc-white" dir="auto">{row.excerpt || t('social.openThread')}</span>
            </Button>
            <IconButton size="11" aria-label={t('social.unsavePost')} title={t('social.unsavePost')} aria-pressed onClick={() => vm.remove(row.id)} data-testid="saved-remove">
              <BookmarkIcon size={19} fill="currentColor" />
            </IconButton>
          </div>
        ))}
        {vm.more && <Button variant="bare" className="min-h-12 w-full text-lc-green" onClick={vm.loadMore}>{t('social.loadMore')}</Button>}
      </Container>
    </InlineReader>
  );
}
