'use client';

import List from '@/components/ui/layout/List';

import Container from '@/components/ui/layout/Container';
import Link from '@/components/ui/navigation/Link';
import { useTranslations } from 'next-intl';
import { guidePath } from '@/utils/guides/guide-urls';
import ObeliskIcon from '@/assets/brand/ObeliskIcon';
import TextButton from '@/components/ui/buttons/TextButton';
import AnalyticsSetting from '@/components/analytics/AnalyticsSetting';
import Text from '@/components/ui/layout/Text';
import Heading from '@/components/ui/layout/Heading';
import Row from '@/components/ui/layout/Row';
import { useState, type ReactElement } from 'react';
import { InstagramIcon, XLogoIcon, YouTubeIcon } from '@/assets/icons';
import { SOCIAL_ACCOUNTS, type SocialAccountId } from '@/constants/marketing/social';

export const GUIDE_SLUGS = [
  { slug: 'what-is-obelisk', tKey: 'marketing.learn.card.whatIsObelisk.title' },
  { slug: 'how-obelisk-works', tKey: 'marketing.learn.card.howObeliskWorks.title' },
  { slug: 'web-of-trust', tKey: 'marketing.learn.card.webOfTrust.title' },
  { slug: 'future-nostr-relays', tKey: 'marketing.learn.card.futureNostrRelays.title' },
] as const;

const SOCIAL_ICONS: Record<SocialAccountId, ReactElement> = {
  instagram: <InstagramIcon size={18} />,
  youtube: <YouTubeIcon size={18} />,
  x: <XLogoIcon size={18} />,
};

export default function Footer() {
  const t = useTranslations();
  const [showAnalytics, setShowAnalytics] = useState(false);

  return (
    <footer className="border-t border-lc-border/50 pt-14 pb-10 px-6" data-testid="site-footer">
      <Container width="6xl">
        <div className="grid gap-10 md:grid-cols-2 lg:grid-cols-[1.3fr_1fr_1fr_1fr_1fr]">
          {/* Brand */}
          <div>
            <Link href="/" className="flex items-center gap-3 mb-4">
              <ObeliskIcon className="w-9 h-9 text-lc-green" />
              <span className="font-extrabold text-xl text-lc-white tracking-tight">
                Obelisk
              </span>
            </Link>
            <Text as="p" variant="muted" className="leading-6 max-w-xs">
              {t('marketing.footer.brandBlurb')}
            </Text>
            <nav aria-label={t('marketing.footer.follow')} className="mt-5">
              <Row gap="2">
                {SOCIAL_ACCOUNTS.map((account) => (
                  <Link
                    key={account.id}
                    href={account.href}
                    target="_blank"
                    aria-label={`${account.network} ${account.handle}`}
                    title={`${account.network} ${account.handle}`}
                    data-testid={`footer-social-${account.id}`}
                    className="w-9 h-9 rounded-full border border-lc-border/70 text-lc-muted flex items-center justify-center transition-colors hover:border-lc-green hover:text-lc-green hover:bg-lc-olive/20"
                  >
                    {SOCIAL_ICONS[account.id]}
                  </Link>
                ))}
              </Row>
            </nav>
          </div>

          {/* Guides */}
          <nav aria-labelledby="footer-guides">
            <Heading as="h3" id="footer-guides" className="text-xs font-bold uppercase tracking-wider text-lc-white mb-4">
              {t('marketing.footer.col.guides')}
            </Heading>
            <List marker="none" spacing="relaxed">
              {GUIDE_SLUGS.map((g) => (
                <li key={g.slug}>
                  <Link
                    href={guidePath(g.slug)}
                    variant="muted" className="text-sm"
                  >
                    {t(g.tKey)}
                  </Link>
                </li>
              ))}
              <li>
                <Link
                  href={guidePath()}
                  variant="text" className="text-sm"
                >
                  {t('marketing.footer.allGuides')} →
                </Link>
              </li>
            </List>
          </nav>

          {/* Product */}
          <nav aria-labelledby="footer-product">
            <Heading as="h3" id="footer-product" className="text-xs font-bold uppercase tracking-wider text-lc-white mb-4">
              {t('marketing.footer.col.product')}
            </Heading>
            <List marker="none" spacing="relaxed">
              <li>
                <Link
                  href="/app"
                  prefetch={false}
                  variant="muted" className="text-sm"
                >
                  {t('marketing.footer.launchApp')}
                </Link>
              </li>
              <li>
                <Link
                  href="/#faq"
                  variant="muted" className="text-sm"
                >
                  {t('marketing.footer.faq')}
                </Link>
              </li>
              <li>
                <Link
                  href="/help"
                  variant="muted" className="text-sm"
                >
                  {t('marketing.footer.help')}
                </Link>
              </li>
              <li>
                <Link
                  href="/support"
                  variant="muted" className="text-sm"
                >
                  {t('marketing.footer.support')}
                </Link>
              </li>
              <li>
                <Link
                  href="https://github.com/obelisk-app/obelisk"
                  target="_blank"
                  variant="muted" className="text-sm"
                >
                  {t('marketing.footer.github')}
                </Link>
              </li>
            </List>
          </nav>

          {/* Community */}
          <nav aria-labelledby="footer-community">
            <Heading as="h3" id="footer-community" className="text-xs font-bold uppercase tracking-wider text-lc-white mb-4">
              {t('marketing.footer.col.community')}
            </Heading>
            <List marker="none" spacing="relaxed">
              <li>
                <Link
                  href="https://lacrypta.ar"
                  target="_blank"
                  variant="muted" className="text-sm"
                >
                  {t('marketing.footer.lacrypta')}
                </Link>
              </li>
              <li>
                <Link
                  href="https://nosta.me/nprofile1qqsdjkgdjkncz8sukvftuehd6ejd0clxa4tcy2ke7gf76cs0ce6gh6qpz3mhxue69uhhyetvv9ujuerpd46hxtnfduqs6amnwvaz7tmwdaejumr0dsvlpy8j"
                  target="_blank"
                  variant="muted" className="text-sm"
                >
                  {t('marketing.footer.nostr')}
                </Link>
              </li>
            </List>
          </nav>

          {/* Legal */}
          <nav aria-labelledby="footer-legal">
            <Heading as="h3" id="footer-legal" className="text-xs font-bold uppercase tracking-wider text-lc-white mb-4">
              {t('marketing.footer.col.legal')}
            </Heading>
            <List marker="none" spacing="relaxed">
              <li>
                <Link
                  href="/privacy"
                  variant="muted" className="text-sm"
                >
                  {t('marketing.footer.privacy')}
                </Link>
              </li>
              <li>
                <Link
                  href="/terms"
                  variant="muted" className="text-sm"
                >
                  {t('marketing.footer.terms')}
                </Link>
              </li>
              <li>
                <Link
                  href="https://github.com/obelisk-app/obelisk/blob/main/LICENSE"
                  variant="muted" className="text-sm"
                >
                  {t('marketing.footer.license')}
                </Link>
              </li>
              <li>
                <Link
                  href="https://github.com/obelisk-app/obelisk/blob/main/ABUSE.md"
                  variant="muted" className="text-sm"
                >
                  {t('marketing.footer.abuse')}
                </Link>
              </li>
              <li>
                <Link
                  href="https://github.com/obelisk-app/obelisk/blob/main/SECURITY.md"
                  variant="muted" className="text-sm"
                >
                  {t('marketing.footer.security')}
                </Link>
              </li>
              <li>
                <TextButton
                  tone="plain"
                  className="text-left text-sm text-lc-white transition-colors hover:text-lc-green hover:no-underline"
                  aria-expanded={showAnalytics}
                  aria-controls="footer-analytics"
                  onClick={() => setShowAnalytics(!showAnalytics)}
                  data-testid="footer-analytics-choice"
                >
                  {t('marketing.footer.analytics')}
                </TextButton>
              </li>
            </List>
          </nav>
        </div>

        <div id="footer-analytics" hidden={!showAnalytics} className="mt-6 max-w-2xl md:ml-auto">
          {showAnalytics && <AnalyticsSetting />}
        </div>
        <div className="mt-12 pt-6 border-t border-lc-border/40 flex flex-wrap items-center justify-between gap-3">
          <Text as="p" variant="caption">{t('marketing.footer.tagline')}</Text>
          <Text as="p" variant="caption">© {new Date().getFullYear()} Fabricio Acosta · AGPL-3.0</Text> {/* i18n-exempt: copyright line, a person's name and a license id */}
        </div>
      </Container>
    </footer>
  );
}
