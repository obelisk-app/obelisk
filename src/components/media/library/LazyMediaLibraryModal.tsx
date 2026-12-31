'use client';

import type { ComponentProps } from 'react';
import { useOnDemandView } from '@/hooks/common/useOnDemandView';
import { useTranslations } from 'next-intl';
import type MediaLibraryModalComponent from './MediaLibraryModal';
import MediaLibraryShell from './MediaLibraryShell';
import ModalHeader from '@/components/ui/overlays/ModalHeader';
import Skeleton from '@/components/ui/animations/Skeleton';

/** Shared loading boundary for settings, pickers, and media-item actions. */
export default function LazyMediaLibraryModal(props: ComponentProps<typeof MediaLibraryModalComponent>) {
  const t = useTranslations();
  const MediaLibraryModal = useOnDemandView(() => import('./MediaLibraryModal'))?.default;
  if (MediaLibraryModal) return <MediaLibraryModal {...props} />;
  return (
    <MediaLibraryShell embedded={props.embedded ?? false} fromSettings={props.fromSettings} onClose={props.onClose} closeOnEscape>
      <div className="flex min-h-0 w-full flex-col" data-testid="media-library-loading">
        <ModalHeader title={t('media.title')} subtitle={t('common.loading')} onClose={props.embedded ? undefined : props.onClose} />
        <Skeleton className="m-4 h-48 rounded-xl" />
      </div>
    </MediaLibraryShell>
  );
}
