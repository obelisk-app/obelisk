'use client';

import { useTranslations } from 'next-intl';
import Button from '@/components/ui/buttons/Button';
import Text from '@/components/ui/layout/Text';
import { useInviteQr } from '@/hooks/settings/invite/useInviteQr';

export default function RelayInviteQr({ link }: { link: string }) {
  const t = useTranslations('settings.invites');
  const { canvas, visible, error, toggle } = useInviteQr(link);
  return <>
    <Button data-testid="relay-invite-qr" variant="outlinePill" size="xs" onClick={toggle} aria-expanded={visible}>
      {visible ? t('hideQr') : t('showQr')}
    </Button>
    {visible && <div className="w-full space-y-2 text-center">
      {error ? <Text as="p" tone="danger" role="alert">{t('qrFailed')}</Text> : <>
        <canvas ref={canvas} aria-label={t('showQr')} role="img" className="mx-auto !h-auto !w-60 max-w-full rounded-xl" />
        <Text as="p" variant="muted">{t('scanQr')}</Text>
      </>}
    </div>}
  </>;
}
