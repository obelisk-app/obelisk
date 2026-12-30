'use client';

import Button from '@/components/ui/buttons/Button';
import type { ZapTarget } from '@/store/chat/message-zap';
import { useMessageZapForm } from '@/hooks/chat/zaps/useMessageZapForm';
import Modal from '@/components/ui/overlays/Modal';
import Input from '@/components/ui/forms/Input';
import { ZapIcon } from '@/assets/icons';
import { useTranslations } from 'next-intl';
import { useFormat } from '@/hooks/common/useFormat';
import ModalHeader from '@/components/ui/overlays/ModalHeader';
import ModalFooter from '@/components/ui/overlays/ModalFooter';
import PayingWalletNote from './PayingWalletNote';
import Label from '@/components/ui/forms/Label';
import FormError from '@/components/ui/forms/FormError';
import Text from '@/components/ui/layout/Text';

/** The zap form for one target: amount (with quick picks), comment, and send on the yellow zap pill. */
export default function MessageZapDialog({ target, close }: { target: ZapTarget; close: () => void }) {
  const t = useTranslations();
  const { formatNumber } = useFormat();
  const vm = useMessageZapForm(target, close);

  return (
    <Modal
      onClose={close}
      aria-label={t('chat.zap.title', { name: vm.displayName })}
      panelClassName="mx-4 flex max-h-[90dvh] w-full min-w-0 max-w-md flex-col overflow-hidden rounded-2xl border border-lc-border bg-lc-dark"
    >
        <ModalHeader
          title={t('chat.zap.title', { name: vm.displayName })}
          className="[&_h2]:line-clamp-2"
          closeClassName="max-sm:h-11 max-sm:w-11"
          icon={<ZapIcon filled className="h-5 w-5 text-yellow-400" />}
          onClose={close}
        />
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          {vm.lud16 && <Text as="p" size="sm" className="mb-3 break-all text-lc-white">{vm.lud16}</Text>}
          {target.post && (
            <div className="mb-4 space-y-1.5 text-xs" data-testid="post-zap-review">
              <Text as="p" size="xs" className="leading-relaxed">{t('chat.zap.publicPost')}</Text>
              <Text as="p" size="xs" className="break-all text-lc-muted">{target.post.scope.relays.join(' · ')}</Text>
            </div>
          )}
          <Label htmlFor={vm.amountId} className="mb-2 block text-xs text-lc-muted">{t('chat.zap.amount')}</Label>
          <Input
            id={vm.amountId}
            type="number"
            inputMode="numeric"
            value={vm.amount}
            min={1}
            disabled={vm.busy}
            onChange={(e) => vm.setAmountText(e.target.value)}
            className="mb-3"
          />
          <div className="mb-3 grid grid-cols-3 gap-2 sm:flex sm:flex-wrap">
            {vm.zapPresets.map(({ emoji, amountSats: a }) => (
              <Button
                variant="bare"
                key={emoji}
                disabled={vm.busy}
                aria-pressed={vm.amount === a}
                type="button"
                onClick={() => vm.setAmount(a)}
                className={`flex min-w-0 items-center justify-center gap-1 rounded-full border px-3 py-1 text-xs transition-colors max-sm:min-h-12 max-sm:flex-col max-sm:rounded-xl max-sm:px-1 max-sm:font-semibold ${
                  vm.amount === a
                    ? 'border-yellow-400 bg-yellow-400 text-lc-black'
                    : 'border-lc-border text-lc-white hover:bg-lc-border/40'
                }`}
              >
                <span className="max-sm:text-base">{emoji}</span>{' '}
                <span className="max-w-full [overflow-wrap:anywhere]">{t('shell.desktop.zaps.sats', { amount: formatNumber(a) })}</span>
              </Button>
            ))}
          </div>
          <Label htmlFor={vm.commentId} className="mb-2 block text-xs text-lc-muted">{t('chat.zap.comment')}</Label>
          <Input
            id={vm.commentId}
            type="text"
            {...vm.comment}
            maxLength={200}
            disabled={vm.busy}
            placeholder={t('chat.zap.commentPlaceholder')}
            className="mb-3"
          />
          <FormError className="mb-3">{vm.error}</FormError>
          {!vm.lud16 && (
            <Text as="p" size="xs" className="mb-3 text-yellow-400">{t('chat.zap.noAddress')}</Text>
          )}
          <PayingWalletNote className="mb-3" />
        </div>
        <ModalFooter
          className="max-sm:gap-0 max-sm:[&>div:last-child]:w-full max-sm:[&_button]:min-h-11 max-sm:[&_button]:grow max-sm:[&_button]:whitespace-normal"
          cancel={vm.busy ? undefined : { onClick: close }}
          actions={[{
            label: vm.busy ? t('common.sending') : t('chat.zap.send', { amount: formatNumber(vm.amount) }),
            onClick: vm.send,
            tone: 'zap',
            disabled: !vm.canSend,
          }]}
        />
    </Modal>
  );
}
