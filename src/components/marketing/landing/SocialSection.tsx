import Link from '@/components/ui/navigation/Link';
import PageSection from '@/components/ui/layout/PageSection';
import Container from '@/components/ui/layout/Container';
import Card from '@/components/ui/layout/Card';
import { useTranslations } from 'next-intl';
import type { ReactElement } from 'react';
import { ExternalIcon, InstagramIcon, XLogoIcon, YouTubeIcon } from '@/assets/icons';
import { SOCIAL_ACCOUNTS, type SocialAccountId } from '@/constants/marketing/social';
import Heading from '@/components/ui/layout/Heading';
import Text from '@/components/ui/layout/Text';

const ICONS: Record<SocialAccountId, ReactElement> = {
  instagram: <InstagramIcon size={24} />,
  youtube: <YouTubeIcon size={24} />,
  x: <XLogoIcon size={24} />,
};

/**
 * Obelisk's official social accounts: one card per network, each opening the
 * profile in a new tab.
 */
export default function SocialSection() {
  const t = useTranslations();
  return (
    <PageSection reveal id="social">
      <Container width="5xl">
        <div className="text-center mb-8">
          <Heading as="h2" variant="section" className="mb-4">
            {t('marketing.social.heading')}
          </Heading>
          <Text as="p" variant="lead" className="max-w-xl mx-auto">
            {t('marketing.social.subtitle')}
          </Text>
        </div>
        <Container width="lg" className="grid grid-cols-1 lg:grid-cols-3 gap-3 lg:max-w-none">
          {SOCIAL_ACCOUNTS.map((account) => (
            <Card variant="interactive" padding="md" key={account.id} asChild>
              <Link
                href={account.href}
                target="_blank"
                rel="noopener noreferrer"
                variant="card"
                className="group"
                data-testid={`landing-social-${account.id}`}
              >
                <span className="grid size-11 shrink-0 place-items-center rounded-full bg-lc-green/10 text-lc-green" aria-hidden="true">
                  {ICONS[account.id]}
                </span>
                <div>
                  <Heading as="h3" className="text-lg font-bold text-lc-white tracking-tight">{account.network}</Heading>
                  <Text as="p" className="text-sm text-lc-muted">{account.handle}</Text>
                </div>
                <span className="home-social-action">
                  {t('marketing.social.follow')}
                  <ExternalIcon size={14} />
                </span>
              </Link>
            </Card>
          ))}
        </Container>
      </Container>
    </PageSection>
  );
}
