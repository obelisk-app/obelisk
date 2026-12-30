'use client';

import { useTranslations } from 'next-intl';
import Button from '@/components/ui/buttons/Button';
import SegmentedControl from '@/components/ui/forms/SegmentedControl';
import Heading from '@/components/ui/layout/Heading';
import type { ContentFilter } from '@/services/social/kinds';
import { CONTENT_FILTERS } from '@/constants/social/kinds';
import type { FeedSort } from '@/services/social/rank';
import { useHistoryDismiss } from '@/hooks/common/useHistoryDismiss';
import { useDismiss } from '@/hooks/common/useDismiss';
import { FilterIcon } from '@/assets/icons';
import Sheet from '@/components/ui/overlays/Sheet';
import SheetActions from '@/components/ui/overlays/SheetActions';
import SheetHeader from '@/components/ui/overlays/SheetHeader';

/**
 * The phone's answer to the chip strips.
 *
 * A bottom sheet rather than a dropdown: it's within thumb reach, and the
 * options are big enough to read, which the 11px chips they replace were
 * not.
 */
export default function FilterSheet({
  filter,
  sort,
  mobile,
  onFilter,
  onSort,
  showHighlights,
  onToggleHighlights,
  onReset,
  onClose,
}: {
  filter: ContentFilter;
  sort: FeedSort;
  /** Phone: a bottom sheet within thumb reach. Pane: a dropdown under the button. */
  mobile: boolean;
  onFilter: (value: ContentFilter) => void;
  onSort: (value: FeedSort) => void;
  showHighlights: boolean;
  onToggleHighlights: () => void;
  onReset: () => void;
  onClose: () => void;
}) {
  const t = useTranslations();
  // Back closes the sheet on a phone. A desktop dropdown is dismissed by
  // clicking away, and pushing history for it would make the back button
  // feel like it did nothing.
  const dismiss = useHistoryDismiss(mobile, onClose);
  useDismiss({ enabled: !mobile, onDismiss: dismiss, outside: 'none' });
  const controls = (
      <div>
        <Heading as="h2" variant="label" className="mb-2">
          {t('social.sortBy')}
        </Heading>
        <SegmentedControl
          aria-label={t('social.sortBy')}
          fit="fill"
          className="mb-5 [&>button]:min-h-11"
          value={sort}
          onChange={onSort}
          options={(['recent', 'top'] as const).map((value) => ({
            value,
            label: t(`social.sort.${value}`),
            testId: `feed-sort-${value}`,
          }))}
        />

        <Heading as="h2" variant="label" className="mb-2">
          {t('social.contentType')}
        </Heading>
        <div className="grid grid-cols-2 gap-2">
          {CONTENT_FILTERS.map((value) => (
            <Button
              variant="bare"
              key={value}
              type="button"
              aria-pressed={filter === value}
              onClick={() => onFilter(value)}
              className={`min-h-11 rounded-full border px-4 py-2.5 text-sm font-semibold transition-colors ${
                filter === value
                  ? 'border-lc-green bg-lc-green/15 text-lc-green'
                  : 'border-lc-border text-lc-white hover:border-lc-green/50'
              }`}
              data-testid={`feed-filter-${value}`}
            >
              {t(`social.filter.${value}`)}
            </Button>
          ))}
        </div>

        {/*
          Sits under the grid rather than beside the filters: it modifies
          Articles, it isn't a fifth thing to choose between.
        */}
        {filter === 'articles' && (
          <Button
            variant="bare"
            type="button"
            onClick={onToggleHighlights}
            aria-pressed={showHighlights}
            className={`mt-2 flex w-full items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left transition-colors ${
              showHighlights ? 'border-lc-green bg-lc-green/10' : 'border-lc-border'
            }`}
            data-testid="feed-highlights-toggle"
          >
            <span className="min-w-0">
              <span className={`block text-sm font-semibold ${showHighlights ? 'text-lc-green' : 'text-lc-white'}`}>
                {t('social.highlights')}
              </span>
              <span className="block text-[11px] text-lc-muted">{t('social.highlightsHint')}</span>
            </span>
            <span
              className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${
                showHighlights ? 'bg-lc-green' : 'bg-lc-border'
              }`}
              aria-hidden="true"
            >
              <span
                className={`absolute top-0.5 h-4 w-4 rounded-full bg-lc-black transition-all ${
                  showHighlights ? 'left-[1.125rem]' : 'left-0.5'
                }`}
              />
            </span>
          </Button>
        )}

        <Button variant="bare" onClick={onReset} disabled={filter === 'all' && sort === 'recent' && !showHighlights}
          className="mt-2 min-h-11 w-full text-sm font-semibold text-lc-white hover:text-lc-green disabled:opacity-50" data-testid="feed-filter-reset">
          {t('social.resetFilters')}
        </Button>
      </div>
  );
  if (mobile) return (
    <Sheet screen="feed-filters" label={t('social.filters')} onClose={dismiss} testId="feed-filter-sheet" zIndex={120}>
      <SheetHeader title={t('social.filters')} icon={<FilterIcon size={20} />} onClose={dismiss} />
      {controls}
      <SheetActions primary={{ label: t('common.done'), onClick: dismiss, testId: 'feed-filter-sheet-close' }} />
    </Sheet>
  );
  return (
    <div className="absolute inset-0 z-[120]" onClick={dismiss} data-testid="feed-filter-sheet">
      <div role="dialog" aria-label={t('social.filters')} onClick={(event) => event.stopPropagation()}
        className="absolute right-2 top-14 max-h-[calc(100%-4rem)] w-80 max-w-[calc(100%-1rem)] overflow-auto rounded-2xl border border-lc-border bg-lc-dark p-4 shadow-2xl">
        {controls}
        <Button variant="pill" className="min-h-11 w-full" onClick={dismiss} data-testid="feed-filter-sheet-close">{t('common.done')}</Button>
      </div>
    </div>
  );
}
