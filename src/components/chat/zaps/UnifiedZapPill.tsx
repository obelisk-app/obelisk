'use client';

import { useTranslations } from 'next-intl';
import { ZapIcon } from '@/assets/icons';
import Text from '@/components/ui/layout/Text';
import UserName from '@/components/identity/UserName';
import { useFormat } from '@/hooks/common/useFormat';
import { topZappers } from '@/utils/shell/panes/message/hover-cards';
import type { MessageZapTotal } from '@/hooks/chat/zaps/useMessageZaps';

/** Read-only on every message, including your own. */
export default function UnifiedZapPill({ total }: { total: MessageZapTotal | null }) {
  const t = useTranslations();
  const { formatNumber } = useFormat();
  if (!total || total.totalSats <= 0) return null;
  const { shown, extra } = topZappers(total.zapperAmounts);
  return (
    <details className="relative inline-block text-xs text-yellow-200" data-testid="unified-zap">
      <summary className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-yellow-500/40 bg-yellow-500/10 px-2 py-0.5" title={t('settings.wallet.presets.details')}>
        <ZapIcon filled size={14} /> {t('shell.desktop.zaps.sats', { amount: formatNumber(total.totalSats) })}
      </summary>
      <div className="absolute bottom-full left-0 z-30 mb-2 max-h-64 w-56 overflow-y-auto rounded-lg border border-lc-border bg-lc-dark p-3 shadow-lg">
        <Text as="p" size="xs">{t('shell.desktop.zaps.count', { count: total.count })}</Text>
        {shown.map(([pubkey, sats]) => (
          <div key={pubkey}><UserName pubkey={pubkey} /> · {t('shell.desktop.zaps.sats', { amount: formatNumber(sats) })}</div>
        ))}
        {extra > 0 && <Text as="p" size="xs">{t('shell.desktop.reactions.andMore', { count: String(extra) })}</Text>}
      </div>
    </details>
  );
}
