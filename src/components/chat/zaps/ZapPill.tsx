'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { ZapIcon } from '@/assets/icons';
import Button from '@/components/ui/buttons/Button';
import Text from '@/components/ui/layout/Text';
import Modal from '@/components/ui/overlays/Modal';
import ModalHeader from '@/components/ui/overlays/ModalHeader';
import UserName from '@/components/identity/UserName';
import { useFormat } from '@/hooks/common/useFormat';
import type { MessageZapTotal } from '@/hooks/chat/zaps/useMessageZaps';
import { useZapperHoverCard } from '@/hooks/shell/panes/message/useZapperHoverCard';

/** A read-only breakdown. The only place to send sats is the zap dialog. */
export default function ZapPill({ total }: { total: MessageZapTotal }) {
  const t = useTranslations();
  const [open, setOpen] = useState(false);
  const { formatNumber } = useFormat();
  const { shown, extra } = useZapperHoverCard(total);
  return (
    <>
      <Button variant="bare" type="button" onClick={() => setOpen(true)} aria-haspopup="dialog"
        title={t('settings.wallet.presets.details')} data-testid="zap-total"
        className="inline-flex items-center gap-1 rounded-full border border-yellow-500/40 bg-yellow-500/10 px-2 py-0.5 text-xs font-medium text-yellow-300 hover:bg-yellow-500/20">
        <ZapIcon size={14} filled />{t('shell.desktop.zaps.sats', { amount: `${total.announcedSats ? '~' : ''}${formatNumber(total.totalSats)}` })}
      </Button>
      {open && (
        <Modal onClose={() => setOpen(false)} aria-label={t('settings.wallet.presets.details')}
          panelClassName="mx-4 w-full max-w-sm rounded-xl border border-lc-border bg-lc-dark text-lc-white shadow-xl">
          <ModalHeader onClose={() => setOpen(false)} icon={<ZapIcon filled className="text-yellow-400" />}
            title={t('shell.desktop.zaps.count', { count: total.count })} />
          <div className="max-h-[60dvh] space-y-2 overflow-y-auto px-5 py-4 text-sm">
            {shown.map(([pubkey, sats]) => (
              <div key={pubkey} className="flex items-center justify-between gap-3">
                <span className="truncate"><UserName pubkey={pubkey} /></span>
                <span className="shrink-0 tabular-nums text-yellow-300">{t('shell.desktop.zaps.sats', { amount: formatNumber(sats) })}</span>
              </div>
            ))}
            {extra > 0 && <Text as="p" size="xs">{t('shell.desktop.reactions.andMore', { count: String(extra) })}</Text>}
            <Text as="p" size="xs" tone="muted">{total.announcedSats
              ? t('chat.zap.announced', { amount: formatNumber(total.announcedSats) }) : t('chat.zap.checkWallet')}</Text>
          </div>
        </Modal>
      )}
    </>
  );
}
