'use client';

import { useTranslations } from 'next-intl';
import Button from '@/components/ui/buttons/Button';
import Heading from '@/components/ui/layout/Heading';
import Text from '@/components/ui/layout/Text';
import { CopyIcon, ShareIcon, ShieldIcon } from '@/assets/icons';
import { useRelayAccessHelp } from '@/hooks/relay/status/useRelayAccessHelp';
import { cn } from '@/utils/style/cn';

const actionClass = 'flex min-h-[46px] flex-[1_1_142px] items-center justify-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-2 text-sm font-semibold hover:bg-white/10';

/**
 * What a person the relay refused can do about it: ask the operator to add
 * their key (the npub ready to copy), or pick another relay. The empty state
 * of the desktop main pane and of the phone's channel list when the relay
 * answered `restricted`.
 */
export default function RelayAccessHelp({ onChooseRelay, className }: { onChooseRelay: () => void; className?: string }) {
  const t = useTranslations();
  const vm = useRelayAccessHelp();
  return (
    <div className={cn('m-auto flex w-full min-w-0 max-w-sm flex-col items-center gap-3 text-center [overflow-wrap:anywhere]', className)} data-testid="relay-access-help">
      <span className="flex h-12 w-12 items-center justify-center rounded-full bg-red-500/10 text-red-400" aria-hidden>
        <ShieldIcon size={22} />
      </span>
      <Heading as="h2" variant="card" className="text-lc-white">{t('shell.relayAccess.title', { host: vm.host })}</Heading>
      <Text as="p" variant="muted">{t('shell.relayAccess.body')}</Text>
      {vm.npub && (
        <div className="grid w-full min-w-0 gap-3 text-lc-white">
          <div className="min-w-0 select-all rounded-[14px] border border-white/15 bg-[#090909] p-3.5 font-mono text-[13px] leading-5" dir="ltr" data-testid="relay-access-npub">{vm.npub}</div>
          <div className="flex flex-wrap gap-2">
            <Button variant="bare" className={actionClass} onClick={vm.copyNpub} data-testid="relay-access-copy-npub">
              <CopyIcon size={19} />{vm.copied ? t('shell.login.signer.copied') : t('shell.login.copyNpub')}
            </Button>
            <Button variant="bare" className={actionClass} onClick={vm.shareProfile} data-testid="relay-access-share-profile">
              <ShareIcon size={19} />{vm.shared ? t('shell.login.linkCopied') : t('shell.login.shareMyProfile')}
            </Button>
          </div>
          {vm.error && <Text as="p" role="alert">{t('shell.login.copyFailed')}</Text>}
        </div>
      )}
      <Text as="p" variant="caption">{t('shell.relayAccess.other')}</Text>
      <Button variant="pill" size="sm" onClick={onChooseRelay} data-testid="relay-access-choose-relay">
        {t('shell.loginRecovery.chooseRelay')}
      </Button>
    </div>
  );
}
