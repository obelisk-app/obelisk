'use client';

import { useTranslations } from 'next-intl';
import Modal from '@/components/ui/overlays/Modal';
import ModalHeader from '@/components/ui/overlays/ModalHeader';
import Heading from '@/components/ui/layout/Heading';
import List from '@/components/ui/layout/List';
import { JoinCommunityForm } from '@/components/relay/JoinCommunityForm';
import { useAddRelay } from '@/hooks/relay/rail/useAddRelay';
import { SUGGESTED_RELAYS } from '@/services/relay/relay-info';
import { SuggestedRelayItem } from './SuggestedRelayItem';

export function AddRelayModal({ onClose }: { onClose: () => void }) {
  const t = useTranslations('shell.rail.addModal');
  const vm = useAddRelay();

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
        <JoinCommunityForm onClose={onClose} />
        {SUGGESTED_RELAYS.length > 0 && (
          <section className="space-y-2">
            <Heading as="h2" variant="panel">{t('suggested')}</Heading>
            <List marker="none" spacing="none" className="flex flex-col gap-2">
              {SUGGESTED_RELAYS.map(({ url }) => (
                <SuggestedRelayItem key={url} url={url} alreadyAdded={vm.isConfigured(url)} onAdded={onClose} />
              ))}
            </List>
          </section>
        )}
      </div>
    </Modal>
  );
}
