import PageSection from '@/components/ui/layout/PageSection';
import Container from '@/components/ui/layout/Container';
import Card from '@/components/ui/layout/Card';
import { useTranslations } from 'next-intl';
import FeatureGlyph from '@/assets/illustrations/marketing/FeatureGlyph';
import { FEATURE_KEYS } from '@/constants/marketing/landing';
import Heading from '@/components/ui/layout/Heading';
import Text from '@/components/ui/layout/Text';
import Link from '@/components/ui/navigation/Link';
import { ChevronRightIcon } from '@/assets/icons';

/**
 * The feature grid: six cards, each with a small animated scene for an icon.
 */
export default function FeaturesSection() {
  const t = useTranslations();
  return (
    <PageSection reveal id="features">
      <Container width="6xl">
        <div className="text-center mb-16">
          <Heading as="h2" variant="section" className="mb-4">
            {t('marketing.features.heading')}
          </Heading>
          <Text as="p" variant="lead" className="max-w-xl mx-auto">
            {t('marketing.features.subtitle')}
          </Text>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {FEATURE_KEYS.map((f) => (
            <Card variant="interactive" padding="2xl" key={f.id} asChild>
              <Link id={`feature-${f.id}`} href={f.href} prefetch={false} variant="card" className="lc-feature group flex flex-col items-start focus-visible:ring-2 focus-visible:ring-lc-green">
                <div className="flex w-full items-center justify-between">
                  <FeatureGlyph feature={f.id} />
                  <span className="home-card-arrow" aria-hidden="true"><ChevronRightIcon size={18} /></span>
                </div>
                <Heading as="h3" variant="card" className="mt-5 mb-1.5">{t(`marketing.features.${f.id}.title`)}</Heading>
                <Text as="p" variant="muted" className="leading-relaxed">{t(`marketing.features.${f.id}.desc`)}</Text>
                <span className="sr-only">{t(`marketing.features.actions.${f.id}`)}</span>
              </Link>
            </Card>
          ))}
        </div>
      </Container>
    </PageSection>
  );
}
