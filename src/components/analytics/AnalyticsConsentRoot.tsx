'use client';

import { useApplyAnalyticsConsent } from '@/hooks/analytics/useAnalyticsConsent';

/** Apply the device preference silently, even when its controls are closed. */
export default function AnalyticsConsentRoot() {
  useApplyAnalyticsConsent();
  return null;
}
