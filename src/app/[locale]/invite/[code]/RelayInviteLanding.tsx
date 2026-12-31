'use client';

import Card from '@/components/ui/layout/Card';
import { useTranslations } from 'next-intl';
import Button from '@/components/ui/buttons/Button';
import { useRelayInviteLanding } from '@/hooks/relay/invite/useRelayInviteLanding';
import Heading from '@/components/ui/layout/Heading';
import Text from '@/components/ui/layout/Text';
import { ShieldCheckIcon, CopyIcon } from '@/assets/icons';

/** An explicit choice avoids redeeming in the browser while opening Android. */
export default function RelayInviteLanding({ code, relay }: { code: string; relay: string }) {
  const t = useTranslations();
  const vm = useRelayInviteLanding(code, relay);

  return (
    <main className="flex min-h-dvh items-center justify-center bg-lc-black p-3 sm:p-6">
      <Card variant="interactive" padding="lg" className="w-full min-w-0 max-w-md rounded-2xl border border-lc-border bg-lc-dark text-center sm:p-6">
        {vm.androidHost ? (
          <div className="flex flex-col items-center gap-4">
            <div className="rounded-full bg-lc-green/10 p-4 text-lc-green"><ShieldCheckIcon size={32} /></div>
            <Heading as="h1" variant="card">{t('common.relayInvite.androidTitle')}</Heading>
            <Text as="p" weight="semibold" tone="accent" className="break-all">{vm.androidHost}</Text>
            <Text as="p" variant="muted">{t('common.relayInvite.androidHint')}</Text>
            <Button variant="pill" size="lg" className="min-h-12 w-full whitespace-normal" onClick={vm.openAndroid} data-testid="invite-open-android">{t('common.relayInvite.androidOpen')}</Button>
            <Button variant="pillSecondary" size="lg" className="min-h-12 w-full whitespace-normal" onClick={vm.continueWeb} data-testid="invite-continue-web">{t('common.relayInvite.continueWeb')}</Button>
            {vm.storageError && <Text as="p" tone="danger" role="alert">{t('common.relayInvite.storageError')}</Text>}
            <Text as="p" variant="caption">{t('common.relayInvite.androidFallback')}</Text>
            <Button variant="outlinePill" size="lg" className="min-h-12 w-full whitespace-normal font-semibold" onClick={vm.copyInvite} data-testid="invite-copy-link" aria-live="polite">
              <CopyIcon />{vm.copied ? t('common.copied') : t('common.relayInvite.copyLink')}
            </Button>
            {vm.copyError && <Text as="p" tone="danger" role="alert">{t('common.relayInvite.copyFailed')}</Text>}
          </div>
        ) : vm.storageError ? (
          <Text as="p" tone="danger" role="alert">{t('common.relayInvite.storageError')}</Text>
        ) : vm.valid ? (
          <>
            <Heading as="h1" variant="card">{t('common.relayInvite.joining')}</Heading>
            <div className="lc-spinner mx-auto mt-4" />
          </>
        ) : (
          <>
            <Heading as="h1" variant="card">{t('common.relayInvite.invalid')}</Heading>
            <Button onClick={vm.goToApp} className="mt-4">{t('common.relayLanding.goToApp')}</Button>
          </>
        )}
      </Card>
    </main>
  );
}
