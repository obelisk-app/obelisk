import { beforeEach, describe, it, expect } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { LocaleProvider } from '@tests/support/intl';
import Footer from '@/components/marketing/site/Footer';
import AnalyticsConsentRoot from '@/components/analytics/AnalyticsConsentRoot';
import { setAnalyticsConsent } from '@/services/analytics/consent';
import { resetAnalyticsPage } from '@tests/support/analytics';
import { SOCIAL_ACCOUNTS } from '@/constants/marketing/social';

describe('Footer', () => {
  it('links the official social accounts as named icons, each in a new tab', () => {
    render(
      <LocaleProvider initialLocale="en">
        <Footer />
      </LocaleProvider>,
    );
    for (const account of SOCIAL_ACCOUNTS) {
      const link = screen.getByTestId(`footer-social-${account.id}`);
      expect(link).toHaveAttribute('href', account.href);
      expect(link).toHaveAttribute('target', '_blank');
      expect(link).toHaveAccessibleName(`${account.network} ${account.handle}`);
    }
  });

  it('renders the 4 guide links using the context locale', () => {
    render(
      <LocaleProvider initialLocale="en">
        <Footer />
      </LocaleProvider>,
    );
    const links = screen.getAllByRole('link').map((a) => a.getAttribute('href'));
    expect(links).toContain('/guides/what-is-obelisk');
    expect(links).toContain('/guides/how-obelisk-works');
    expect(links).toContain('/guides/web-of-trust');
    expect(links).toContain('/guides/future-nostr-relays');
    expect(links).toContain('/guides');
  });

  it('links stay in the language being read: Spanish links carry /es', () => {
    render(
      <LocaleProvider initialLocale="es">
        <Footer />
      </LocaleProvider>,
    );
    const links = screen.getAllByRole('link').map((a) => a.getAttribute('href'));
    expect(links).toContain('/es/guides/what-is-obelisk');
    expect(links).toContain('/es/guides');
    expect(links).toContain('/es/app');
    expect(links).toContain('/es/privacy');
    expect(links).toContain('/es/terms');
    expect(links).toContain('/es/support');
    expect(links).not.toContain('/guides/what-is-obelisk');
    // External links are left alone.
    expect(links).toContain('https://lacrypta.ar');
  });

  it('includes product, community, legal, and FAQ links', () => {
    render(
      <LocaleProvider initialLocale="en">
        <Footer />
      </LocaleProvider>,
    );
    const links = screen.getAllByRole('link').map((a) => a.getAttribute('href'));
    expect(links).toContain('/app');
    expect(links).toContain('/#faq');
    expect(links).toContain('/help');
    expect(links).toContain('/support');
    expect(links).toContain('/privacy');
    expect(links).toContain('/terms');
    expect(links).toContain('https://github.com/obelisk-app/obelisk');
    expect(links).toContain('https://lacrypta.ar');
    expect(links).toContain('https://github.com/obelisk-app/obelisk/blob/main/LICENSE');
    expect(links).toContain('https://github.com/obelisk-app/obelisk/blob/main/ABUSE.md');
    expect(links).toContain('https://github.com/obelisk-app/obelisk/blob/main/SECURITY.md');
    expect(screen.getByText(/© \d{4} Fabricio Acosta · AGPL-3.0/)).toBeInTheDocument();
  });

  describe('the Google Analytics link', () => {
    beforeEach(resetAnalyticsPage);

    it.each(['en', 'es', 'pt'] as const)('shows the preference inline only after a click (%s)', (locale) => {
      setAnalyticsConsent('denied');
      render(
        <LocaleProvider initialLocale={locale}>
          <Footer />
          <AnalyticsConsentRoot />
        </LocaleProvider>,
      );
      expect(screen.queryByTestId('analytics-setting')).toBeNull();
      fireEvent.click(screen.getByTestId('footer-analytics-choice'));
      expect(screen.getByTestId('site-footer')).toContainElement(screen.getByTestId('analytics-setting'));
      expect(screen.getByTestId('analytics-setting-denied')).toHaveAttribute('aria-pressed', 'true');
      fireEvent.click(screen.getByTestId('footer-analytics-choice'));
      expect(screen.queryByTestId('analytics-setting')).toBeNull();
    });
  });
});
