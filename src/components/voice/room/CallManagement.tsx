'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { PhoneOffIcon, ShieldCheckIcon } from '@/assets/icons';
import Button from '@/components/ui/buttons/Button';
import Text from '@/components/ui/layout/Text';
import { Modal, ModalHeader } from '@/components/ui/overlays';
import CallGuest from './CallGuest';

export default function CallManagement({ guests, remove, leave }: {
  guests: readonly string[]; remove: (pk: string) => void; leave: () => void;
}) {
  const t = useTranslations();
  const [panel, setPanel] = useState<'closed' | 'list' | 'end'>('closed');
  return (
    <>
      <Button variant="bare" className="flex min-h-11 shrink-0 items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 text-xs font-semibold text-white hover:bg-white/20 focus-visible:ring-2 focus-visible:ring-lc-green"
        aria-label={t('voice.manageCall')} title={t('voice.manageCall')} aria-haspopup="dialog" onClick={() => setPanel('list')}>
        <ShieldCheckIcon size={18} className="text-lc-green" /><span className="hidden sm:inline">{t('voice.manageCall')}</span>
      </Button>
      {panel !== 'closed' && <Modal onClose={() => setPanel('closed')} aria-label={t('voice.manageCall')}
        panelClassName="mx-3 flex max-h-[85dvh] w-full max-w-sm flex-col overflow-hidden rounded-3xl border border-lc-border bg-lc-dark text-lc-white shadow-2xl">
        <ModalHeader title={t('voice.manageCall')} onClose={() => setPanel('closed')} icon={<ShieldCheckIcon size={20} className="text-lc-green" />} />
        <div className="min-h-0 overflow-y-auto px-4 py-2">
          {guests.length === 0 && <Text as="p" className="py-4 text-center text-sm text-lc-muted">{t('voice.noGuests')}</Text>}
          {guests.map(pk => <CallGuest key={pk} pubkey={pk} remove={remove} />)}
        </div>
        <div className="space-y-2 border-t border-lc-border p-4">
          {panel === 'end' && <Button variant="ghost" className="w-full" onClick={() => setPanel('list')}>{t('common.cancel')}</Button>}
          <Button variant="bare" className="flex min-h-11 w-full items-center justify-center gap-2 rounded-full border border-red-400/35 bg-red-500/10 px-3 py-2 text-sm font-semibold text-red-300 hover:bg-red-500/20"
            onClick={panel === 'end' ? leave : () => setPanel('end')}><PhoneOffIcon size={18} />{t(panel === 'end' ? 'voice.confirmEnd' : 'voice.endHosted')}</Button>
        </div>
      </Modal>}
    </>
  );
}
