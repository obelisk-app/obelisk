import Image from 'next/image';
import { useTranslations } from 'next-intl';
import { ExternalIcon } from '@/assets/icons';
import conference from '@/assets/illustrations/marketing/obelisk-labitconf-2026.webp';
import portrait from '@/assets/illustrations/marketing/fabricio-acosta.webp';
import CreatorLink from '@/components/marketing/site/CreatorLink';
import Heading from '@/components/ui/layout/Heading';
import Text from '@/components/ui/layout/Text';
import Card from '@/components/ui/layout/Card';
import PageSection from '@/components/ui/layout/PageSection';
import Container from '@/components/ui/layout/Container';
import Link from '@/components/ui/navigation/Link';

export default function FeaturedSection() {
  const t = useTranslations();
  return (
    <PageSection id="featured">
      <Container width="5xl">
        <Heading as="h2" variant="label" className="mb-5">
          {t('marketing.landing.featured.heading')}
        </Heading>
        <Card as="article" padding="none" radius="2xl" className="grid items-center gap-6 border-lc-green/25 p-4 sm:p-7 lg:grid-cols-[0.95fr_1.05fr] lg:gap-8">
          <Image src={conference} alt={t('marketing.landing.featured.photoAlt')} width={800} height={602}
            sizes="(min-width: 1024px) 445px, 95vw" className="h-auto w-full rounded-xl" />
          <div className="min-w-0">
            <Text as="p" size="xs" weight="bold" tone="accent" variant="label" className="mb-3">{/* i18n-exempt: conference brand */}LABITCONF 2026</Text>
            <Heading as="h3" className="text-pretty text-2xl font-bold leading-tight tracking-tight text-lc-white sm:text-3xl">{t('marketing.landing.featured.title')}</Heading>
            <div className="my-4 flex flex-wrap gap-x-4 gap-y-1 text-sm font-medium text-lc-green">
              <time dateTime="2026-10-31T14:50:00-03:00">{t('marketing.landing.featured.date')}</time>
              <span>{t('marketing.landing.featured.time')}</span>
            </div>
            <Text as="p" variant="muted" className="text-pretty leading-relaxed">{t('marketing.landing.featured.abstract')}</Text>
            <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-white/10 pt-5">
              <div className="flex items-center gap-3">
                <Image src={portrait} alt="" width={48} height={48} className="size-12 rounded-full ring-1 ring-white/20" />
                <div>
                  <Text as="p" size="xs" tone="muted">{t('marketing.landing.featured.speaker')}</Text>
                  <Text as="p" weight="semibold"><CreatorLink page="profile" /></Text>
                </div>
              </div>
              <Link
                href="https://www.labitconf.com/agenda?talk=1a155716-2f29-5227-b29a-654ccad7dc13"
                target="_blank"
                rel="noopener noreferrer"
                variant="button"
                buttonVariant="pillSecondary"
                size="sm"
                className="inline-flex min-h-11 w-full items-center justify-center gap-2 sm:w-auto"
              >
                {t('marketing.landing.featured.cta')}
                <ExternalIcon size={16} />
              </Link>
            </div>
          </div>
        </Card>
      </Container>
    </PageSection>
  );
}
