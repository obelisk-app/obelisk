'use client';

import { useRef } from 'react';
import { useTranslations } from 'next-intl';
import FileInput from '@/components/ui/forms/FileInput';
import Input from '@/components/ui/forms/Input';
import ModalHeader from '@/components/ui/overlays/ModalHeader';
import MediaLibraryShell from './MediaLibraryShell';
import LibraryTabs from './LibraryTabs';
import LibraryActions from './LibraryActions';
import MediaKindFilter from './MediaKindFilter';
import ServerMediaSection from './ServerMediaSection';
import Button from '@/components/ui/buttons/Button';
import FavoriteItemsSection from './FavoriteItemsSection';
import PackGrid from './PackGrid';
import MediaLibraryOverlays from './MediaLibraryOverlays';
import LibraryPackViewer from './LibraryPackViewer';
import LibraryItemMenu from './LibraryItemMenu';
import { useMediaLibraryModal } from '@/hooks/media/library/useMediaLibraryModal';
import type { LibraryServer } from '@/hooks/media/library/useMediaLibrary';
import type { LibraryTab, MediaFilter, SelectedMedia } from '@/types/media/library';

/**
 * Media packs: browse the marketplace, your own packs and favourites, or
 * (with `server`) pick the packs a relay offers. Opened with
 * `initialSelection`, it is just the item menu for that one item. State and
 * actions come from `useMediaLibraryModal`.
 */
export default function MediaLibraryModal({
  onClose,
  embedded = false,
  fromSettings = false,
  server,
  initialTab = server ? 'server' : 'discover',
  initialKind = 'all',
  initialSelection,
  onInsert,
}: {
  onClose: () => void;
  embedded?: boolean;
  fromSettings?: boolean;
  server?: LibraryServer;
  initialTab?: LibraryTab;
  initialKind?: MediaFilter;
  initialSelection?: SelectedMedia;
  onInsert?: (selection: SelectedMedia) => void;
}) {
  const t = useTranslations();
  const vm = useMediaLibraryModal({ onClose, server, initialTab, initialKind, initialSelection, onInsert });
  const uploadRef = useRef<HTMLInputElement>(null);

  if (vm.mode === 'item' && vm.selectedMedia) return <LibraryItemMenu vm={vm} selection={vm.selectedMedia} />;
  if (vm.mode === 'pack' && vm.viewingPack) return <LibraryPackViewer vm={vm} pack={vm.viewingPack} closeOnEscape />;

  return (
    <MediaLibraryShell embedded={embedded} fromSettings={fromSettings} onClose={onClose} closeOnEscape={vm.closeOnEscape}>
      {!vm.isServer && <FileInput ref={uploadRef} accept="image/png,image/jpeg,image/webp,image/gif" aria-label={t('media.upload')} onChange={(event) => vm.uploadPicked(event.target)} />}
      <main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto overscroll-contain">
        <ModalHeader title={t('media.title')} subtitle={onInsert ? t('media.draftHint') : t('media.subtitle')} onClose={embedded ? undefined : onClose} closeLabel={t('media.close')} />
        <div className="library-tools flex shrink-0 flex-wrap items-center gap-2 px-3 pt-3">
          <Input
            type="search"
            value={vm.query}
            onChange={(event) => vm.setQuery(event.target.value)}
            placeholder={t('media.searchPlaceholder')}
            aria-label={t('media.searchPlaceholder')}
            className="min-h-11 min-w-0 flex-[1_1_15rem] rounded-xl border-lc-control text-base sm:text-sm"
          />
          {!vm.isServer && <LibraryActions busy={vm.busy} onUpload={() => uploadRef.current?.click()} onCreate={vm.createPack} className="grid flex-[1_1_17rem] grid-cols-2 gap-2" />}
        </div>
        <div className="library-tabs shrink-0 overflow-x-auto border-b border-lc-border p-3">
          <div className="grid grid-cols-3 gap-1"><LibraryTabs tab={vm.tab} setTab={vm.setTab} server={vm.isServer} /></div>
        </div>

        <MediaKindFilter value={vm.kindFilter} onChange={vm.setKindFilter} />

        <div className="library-results min-h-48 flex-1 overflow-y-auto p-4" key={`${vm.tab}:${vm.kindFilter}`}>
          {vm.savedOffer && <Button onClick={vm.saveOffer}>{t('media.pack.saveNamed', { title: vm.savedOffer.title })}</Button>}
          <Button className="mb-3" variant="outline" size="sm" onClick={vm.merge} disabled={vm.isServer && !vm.canEditServer}>{t('media.manage.merge')}</Button>
          {vm.tab === 'server' && vm.isServer && <ServerMediaSection vm={vm} />}
          {vm.tab === 'favorites' && vm.favoriteItemsShown.length > 0 && <FavoriteItemsSection vm={vm} />}
          <PackGrid vm={vm} />
        </div>
        {vm.message && <div className="shrink-0 border-t border-lc-border px-4 py-2 text-xs text-lc-green">{vm.message}</div>}
      </main>

      <MediaLibraryOverlays vm={vm} />
    </MediaLibraryShell>
  );
}
