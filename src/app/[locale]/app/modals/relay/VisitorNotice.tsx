'use client';

import { useTranslations } from 'next-intl';
import { ServerIcon } from '@/assets/icons';
import RelayAccessKey from '@/components/relay/RelayAccessKey';
import Modal from '@/components/ui/overlays/Modal';
import ModalHeader from '@/components/ui/overlays/ModalHeader';
import ModalFooter from '@/components/ui/overlays/ModalFooter';
import { useVisitorNotice } from '@/hooks/chat/composer/useVisitorNotice';

export function VisitorNotice() {
  const t = useTranslations();
  const vm = useVisitorNotice();
  if (!vm) return null;
  return (
    <Modal onClose={vm.close} aria-label={t('chat.visitor.title')} testId="visitor-notice" panelClassName="mx-4 max-h-[92dvh] w-full min-w-0 max-w-md overflow-y-auto rounded-xl border border-lc-green/50 bg-lc-card p-5 shadow-2xl">
      <ModalHeader variant="alert" tone="accent" icon={<ServerIcon size={22} />} title={t('chat.visitor.title')} subtitle={vm.message} />
      <RelayAccessKey visitor />
      <ModalFooter variant="alert" actions={[
        { label: t('common.close'), onClick: vm.close },
        ...(vm.verify ? [{ label: t('chat.visitor.check'), onClick: vm.verify }] : []),
      ]} />
    </Modal>
  );
}
