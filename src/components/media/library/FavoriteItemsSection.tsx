'use client';

import { useTranslations } from 'next-intl';
import type { MediaLibraryModel } from '@/hooks/media/library/useMediaLibraryModal';
import Button from '@/components/ui/buttons/Button';
import { useMediaSelection } from '@/hooks/media/library/useMediaSelection';
import MediaItemGrid from './MediaItemGrid';
import Heading from '@/components/ui/layout/Heading';

/** The individually saved items, above the saved packs in the favourites tab. */
export default function FavoriteItemsSection({ vm }: { vm: MediaLibraryModel }) {
  const t = useTranslations();
  const selection = useMediaSelection(vm.favoriteItemsShown);
  return (
    <section className="mb-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Heading as="h3" variant="panel">{t('media.individualFavorites')}</Heading>
        <Button variant="outline" size="sm" aria-pressed={selection.selecting} onClick={selection.toggleMode}>{t(selection.selecting ? 'common.cancel' : 'media.selectMany')}</Button>
      </div>
      <MediaItemGrid
        items={vm.favoriteItemsShown}
        busy={vm.busy}
        selected={selection.urls}
        onSelect={selection.selecting ? selection.toggle : undefined}
        favorites={vm.favorites.items}
        onOpen={selection.selecting ? selection.toggle : vm.openFavorite}
        onFavorite={selection.selecting ? undefined : vm.toggleItem}
      />
      {selection.selecting && <Button className="sticky bottom-0 mt-3" disabled={vm.busy || !selection.selected.length} onClick={() => vm.copyItems(selection.selected)}>{t('media.manage.copySelected', { count: selection.selected.length })}</Button>}
    </section>
  );
}
