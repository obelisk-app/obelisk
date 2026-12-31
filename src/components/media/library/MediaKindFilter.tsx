'use client';

import { useTranslations } from 'next-intl';
import Chip from '@/components/ui/data/Chip';
import type { MediaFilter } from '@/types/media/library';

const MEDIA_FILTERS: readonly MediaFilter[] = ['all', 'emoji', 'gif', 'sticker'];

/** The kind chips: all, emoji, GIFs, stickers. */
export default function MediaKindFilter({ value, onChange }: { value: MediaFilter; onChange: (next: MediaFilter) => void }) {
  const t = useTranslations();
  return (
    <div className="library-kinds flex shrink-0 gap-1 overflow-x-auto border-b border-lc-border px-2 py-2 sm:px-3" role="group" aria-label={t('media.filterByType')}>
      {MEDIA_FILTERS.map((kind) => (
        <Chip key={kind} size="touch" className="min-h-9 px-2 sm:px-4 border-lc-control aria-pressed:border-lc-green" onClick={() => onChange(kind)} state={value === kind ? 'selected' : 'idle'}>
          {t(`media.filter.${kind}`)}
        </Chip>
      ))}
    </div>
  );
}
