'use client';

import { useTranslations } from 'next-intl';
import Button from '@/components/ui/buttons/Button';
import Text from '@/components/ui/layout/Text';
import { CopyIcon, ShareIcon } from '@/assets/icons';
import { useRelayAccessHelp } from '@/hooks/relay/status/useRelayAccessHelp';

const actionClass = 'flex min-h-[46px] flex-[1_1_142px] items-center justify-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-2 text-sm font-semibold hover:bg-white/10';

export default function RelayAccessKey({ visitor = false }: { visitor?: boolean }) {
  const t = useTranslations();
  const vm = useRelayAccessHelp();
  if (!vm.npub) return null;
  return (
    <div className="grid w-full min-w-0 gap-3 text-center text-lc-white [overflow-wrap:anywhere]">
      {visitor && <Text as="p" size="sm" className="mt-3">{t('chat.visitor.request')}</Text>}
      <div className="min-w-0 select-all rounded-[14px] border border-white/15 bg-[#090909] p-3.5 font-mono text-[13px] leading-5" dir="ltr" data-testid="relay-access-npub">{vm.npub}</div>
      <div className="flex flex-wrap gap-2">
        <Button variant="bare" className={actionClass} onClick={vm.copyNpub} data-testid="relay-access-copy-npub">
          <CopyIcon size={19} />{vm.copied ? t('shell.login.signer.copied') : visitor ? t('shell.user.copyNpub') : t('shell.login.copyNpub')}
        </Button>
        <Button variant="bare" className={actionClass} onClick={visitor ? vm.shareNpub : vm.shareProfile} data-testid={visitor ? 'visitor-share-npub' : 'relay-access-share-profile'}>
          <ShareIcon size={19} />{visitor ? t('social.share') : vm.shared ? t('shell.login.linkCopied') : t('shell.login.shareMyProfile')}
        </Button>
      </div>
      {vm.error && <Text as="p" role="alert">{t('shell.login.copyFailed')}</Text>}
    </div>
  );
}
