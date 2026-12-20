'use client';

import { useTranslations } from 'next-intl';
import CommunityDirectory from '@/components/relay/CommunityDirectory';
import Sheet from '@/components/ui/overlays/Sheet';
import SheetHeader from '@/components/ui/overlays/SheetHeader';

export function AddRelaySheet({ close }: { close: () => void }) {
  const t = useTranslations('shell.rail.addModal');

  return (
    <Sheet onClose={close} screen="add-relay" label={t('title')} maxHeight="88%">
      <SheetHeader title={t('title')} onClose={close} />
      <div className="server-sheet-body space-y-5">
        <CommunityDirectory onClose={close} />
      </div>
    </Sheet>
  );
}
