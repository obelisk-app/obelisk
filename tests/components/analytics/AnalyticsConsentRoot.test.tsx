import { act, render } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import AnalyticsConsentRoot from '@/components/analytics/AnalyticsConsentRoot';
import { _resetAnalyticsConsentForTest } from '@/services/analytics/consent';
import { ANALYTICS_CONSENT_KEY } from '@/constants/analytics/consent';
import { startAnalytics, stopAnalytics } from '@/services/analytics/gtag';

vi.mock('@/services/analytics/gtag', () => ({ startAnalytics: vi.fn(), stopAnalytics: vi.fn() }));

beforeEach(() => {
  window.localStorage.clear();
  _resetAnalyticsConsentForTest();
  vi.clearAllMocks();
});

it.each([null, 'invalid'])('starts silently off for choice %s', choice => {
  if (choice) localStorage.setItem(ANALYTICS_CONSENT_KEY, choice);
  const view = render(<AnalyticsConsentRoot />);
  expect(view.container).toBeEmptyDOMElement();
  expect(startAnalytics).not.toHaveBeenCalled();
  expect(stopAnalytics).toHaveBeenCalled();
});

it('honors a saved grant and a later cross-tab opt-out with the controls closed', () => {
  localStorage.setItem(ANALYTICS_CONSENT_KEY, 'granted');
  const view = render(<AnalyticsConsentRoot />);
  expect(startAnalytics).toHaveBeenCalled();
  localStorage.setItem(ANALYTICS_CONSENT_KEY, 'denied');
  act(() => { window.dispatchEvent(new StorageEvent('storage', { key: ANALYTICS_CONSENT_KEY })); });
  expect(stopAnalytics).toHaveBeenCalled();
  expect(view.container).toBeEmptyDOMElement();
});
