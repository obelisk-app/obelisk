'use client';

import Card from '@/components/ui/layout/Card';
import { useTranslations } from 'next-intl';
import AnalyticsChoiceButtons from '@/components/analytics/AnalyticsChoiceButtons';
import { useAnalyticsConsent } from '@/hooks/analytics/useAnalyticsConsent';
import { setAnalyticsConsent } from '@/services/analytics/consent';
import Heading from '@/components/ui/layout/Heading';
import Text from '@/components/ui/layout/Text';
import Skeleton from '@/components/ui/animations/Skeleton';

/**
 * Settings > Data on this device and the site footer: changeable at any
 * time. "Don't allow" takes effect at once, without a reload: Google's
 * opt-out flag is set and the `_ga*` cookies are deleted.
 */
export default function AnalyticsSetting() {
  const t = useTranslations();
  const { known, choice } = useAnalyticsConsent();
  const status = choice === 'granted'
    ? t('common.analyticsConsent.currentGranted')
    : choice === 'denied'
      ? t('common.analyticsConsent.currentDenied')
      : t('common.analyticsConsent.unset');
  return (
    <Card as="section" surface="transparent" radius="lg" data-testid="analytics-setting">
      <Heading as="h3" variant="panel">{t('common.analyticsConsent.title')}</Heading>
      <Text as="p" variant="caption" className="mt-1 leading-5">{t('common.analyticsConsent.body')}</Text>
      {known ? (
        <Text as="p" role="status" className="mt-2 text-sm" data-testid="analytics-setting-status">{status}</Text>
      ) : (
        <Skeleton variant="pulse" className="mt-1.5 h-3 w-40 rounded bg-lc-border" />
      )}
      <div className="mt-3 sm:max-w-xs">
        <AnalyticsChoiceButtons choice={choice} onChoose={setAnalyticsConsent} />
      </div>
    </Card>
  );
}
