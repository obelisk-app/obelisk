import { beforeEach, describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { LocaleProvider } from '@tests/support/intl';
import Footer from '@/components/marketing/site/Footer';
import AnalyticsConsentRoot from '@/components/analytics/AnalyticsConsentRoot';
import { setAnalyticsConsent } from '@/services/analytics/consent';
import { resetAnalyticsPage } from '@tests/support/analytics';
import { SOCIAL_ACCOUNTS } from '@/constants/marketing/social';

describe('Footer', () => {
  it.each(['en', 'es', 'pt'] as const)('opens the community Nostr profile on Obelisk (%s)', (locale) => {
    render(<LocaleProvider initialLocale={locale}><Footer /></LocaleProvider>);
    const links = screen.getAllByRole('link').map((link) => link.getAttribute('href'));
    expect(links).toContain('https://obelisk.ar/p/fabri@obelisk.ar');
    expect(links.some((url) => url?.includes('nosta.me'))).toBe(false);
  });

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
    const author = screen.getByRole('link', { name: 'Fabricio Acosta' });
    expect(author.closest('p')).toHaveTextContent(`© ${new Date().getFullYear()} Fabricio Acosta · AGPL-3.0`);
  });

  describe('the Google Analytics link', () => {
    beforeEach(resetAnalyticsPage);

    it.each(['en', 'es', 'pt'] as const)('keeps consent controls out of the public footer (%s)', (locale) => {
      setAnalyticsConsent('denied');
      render(
        <LocaleProvider initialLocale={locale}>
          <Footer />
          <AnalyticsConsentRoot />
        </LocaleProvider>,
      );
      expect(screen.getByTestId('site-footer')).not.toHaveTextContent('Google Analytics');
      expect(screen.queryByTestId('footer-analytics-choice')).toBeNull();
      expect(screen.queryByTestId('analytics-setting')).toBeNull();
    });
  });
});
