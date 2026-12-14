'use client';

import { useTranslations } from 'next-intl';
import { JoinCommunityForm } from '@/components/relay/JoinCommunityForm';
import Heading from '@/components/ui/layout/Heading';
import Sheet from '@/components/ui/overlays/Sheet';
import SheetActions from '@/components/ui/overlays/SheetActions';
import SheetHeader from '@/components/ui/overlays/SheetHeader';
import { useAddRelay } from '@/hooks/relay/rail/useAddRelay';
import { SUGGESTED_RELAYS } from '@/services/relay/relay-info';
import { PlusIcon } from '@/assets/icons';
import { SuggestedRelayItem } from './SuggestedRelayItem';

export function AddRelaySheet({ close }: { close: () => void }) {
  const t = useTranslations('shell.rail.addModal');
  const vm = useAddRelay();

  return (
    <Sheet onClose={close} screen="add-relay" label={t('title')} maxHeight="88%">
      <SheetHeader
        icon={<PlusIcon size={null} />}
        title={t('title')}
        subtitle={t('joinHelp')}
      />
      <div className="max-h-[52dvh] space-y-5 overflow-y-auto">
        <JoinCommunityForm onClose={close} />
        {SUGGESTED_RELAYS.length > 0 && (
          <section className="space-y-2">
            <Heading as="h2" variant="panel">{t('suggested')}</Heading>
            {SUGGESTED_RELAYS.map(({ url }) => (
              <SuggestedRelayItem key={url} url={url} alreadyAdded={vm.isConfigured(url)} onAdded={close} />
            ))}
          </section>
        )}
      </div>
      <SheetActions onCancel={close} dismiss="close" />
    </Sheet>
  );
}
