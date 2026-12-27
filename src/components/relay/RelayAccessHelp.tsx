'use client';

import { useTranslations } from 'next-intl';
import Button from '@/components/ui/buttons/Button';
import Heading from '@/components/ui/layout/Heading';
import Text from '@/components/ui/layout/Text';
import { ShieldIcon } from '@/assets/icons';
import { useCurrentRelayUrl } from '@/services/nostr-bridge';
import { shortHost } from '@/utils/relay-url/url-host';
import RelayAccessKey from './RelayAccessKey';
import { cn } from '@/utils/style/cn';

/**
 * What a person the relay refused can do about it: ask the operator to add
 * their key (the npub ready to copy), or pick another relay. The empty state
 * of the desktop main pane and of the phone's channel list when the relay
 * answered `restricted`.
 */
export default function RelayAccessHelp({ onChooseRelay, className }: { onChooseRelay: () => void; className?: string }) {
  const t = useTranslations();
  const relay = useCurrentRelayUrl();
  return (
    <div className={cn('m-auto flex w-full min-w-0 max-w-sm flex-col items-center gap-3 text-center [overflow-wrap:anywhere]', className)} data-testid="relay-access-help">
      <span className="flex h-12 w-12 items-center justify-center rounded-full bg-red-500/10 text-red-400" aria-hidden>
        <ShieldIcon size={22} />
      </span>
      <Heading as="h2" variant="card" className="text-lc-white">{t('shell.relayAccess.title', { host: shortHost(relay) })}</Heading>
      <Text as="p" variant="muted">{t('shell.relayAccess.body')}</Text>
      <RelayAccessKey />
      <Text as="p" variant="caption">{t('shell.relayAccess.other')}</Text>
      <Button variant="pill" size="sm" onClick={onChooseRelay} data-testid="relay-access-choose-relay">
        {t('shell.loginRecovery.chooseRelay')}
      </Button>
    </div>
  );
}
