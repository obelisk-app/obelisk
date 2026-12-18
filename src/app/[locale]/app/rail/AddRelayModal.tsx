'use client';

import { useTranslations } from 'next-intl';
import Modal from '@/components/ui/overlays/Modal';
import ModalHeader from '@/components/ui/overlays/ModalHeader';
import CommunityDirectory from '@/components/relay/CommunityDirectory';

export function AddRelayModal({ onClose }: { onClose: () => void }) {
  const t = useTranslations('shell.rail.addModal');

  return (
    <Modal onClose={onClose} surface="card"
      panelClassName="mx-4 flex max-h-[85vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-lc-border bg-lc-dark shadow-2xl"
    >
      <ModalHeader
        title={t('title')}
        subtitle={t('joinHelp')}
        onClose={onClose}
      />
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4">
        <CommunityDirectory onClose={onClose} />
      </div>
    </Modal>
  );
}
