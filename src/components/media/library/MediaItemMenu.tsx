'use client';

import MediaThumb from '@/components/media/library/MediaThumb';
import Button from '@/components/ui/buttons/Button';
import { useCopyButton } from '@/hooks/common/useCopyButton';
import { CopyIcon, CheckIcon, PlusIcon } from '@/assets/icons';
import Modal from '@/components/ui/overlays/Modal';
import ModalHeader from '@/components/ui/overlays/ModalHeader';
import { useTranslations } from 'next-intl';
import type { SelectedMedia } from '@/types/media/library';

/** What can be done with one item: view its pack, start a pack with it, favourite it. */
export default function MediaItemMenu({ selection, favorite, busy, server, onClose, onViewPack, onFavorite, onCreatePack, onAddToPack, onInsert }: {
  onInsert?: (selection: SelectedMedia) => void;
  selection: SelectedMedia;
  favorite: boolean;
  busy: boolean;
  server: boolean;
  onClose: () => void;
  onViewPack: () => void;
  onFavorite: () => void;
  onAddToPack?: () => void;
  onCreatePack?: () => void;
}) {
  const t = useTranslations();
  const { item, pack } = selection;
  const link = useCopyButton(item.url);
  return (
    <Modal layerClassName="z-[130]" onClose={onClose} testId="media-item-menu" panelClassName="mx-3 flex max-h-[94dvh] w-full max-w-sm flex-col overflow-y-auto rounded-xl border border-lc-border bg-lc-dark shadow-xl">
      <ModalHeader
        title={<>:{item.name}:</>}
        subtitle={pack ? t('media.item.fromPack', { kind: t(`media.kind.${item.kind}`), title: pack.title }) : t('media.item.individual', { kind: t(`media.kind.${item.kind}`) })}
        onClose={onClose}
        closeLabel={t('media.closeActions')}
      />
      <div className="flex h-[min(28dvh,220px)] shrink-0 items-center justify-center bg-lc-black p-4">
        <MediaThumb src={item.url} alt={":" + item.name + ":"} className="max-h-full max-w-full object-contain" />
      </div>
      <div className="grid gap-2 p-4">
        {onInsert && <Button size="lg" onClick={() => onInsert(selection)}><PlusIcon />{t('media.insert')}</Button>}
        <Button variant="outline" size="lg" aria-live="polite" onClick={link.copy}>
          {link.done ? <CheckIcon /> : <CopyIcon />}{t(link.done ? 'common.copied' : 'media.copyLink')}
        </Button>
        {pack && <Button variant="secondary" size="lg" onClick={onViewPack}>{t('media.item.viewPack', { title: pack.title })}</Button>}
        {onAddToPack && <Button variant="secondary" disabled={busy} onClick={onAddToPack}>{t(server ? 'media.manage.addToServer' : 'media.manage.addToPack')}</Button>}
        {!server && onCreatePack && <Button variant="outline" tone="accent" size="sm" onClick={onCreatePack}>{t('media.createPackWithItem')}</Button>}
        {!server && <Button variant={onInsert ? 'secondary' : 'primary'} size="lg" disabled={busy} onClick={onFavorite}>{t(favorite ? 'media.item.removeFromFavorites' : 'media.item.addToFavorites')}</Button>}
      </div>
    </Modal>
  );
}
