import PageSection from '@/components/ui/layout/PageSection';
import Container from '@/components/ui/layout/Container';
import List from '@/components/ui/layout/List';
import { useTranslations } from 'next-intl';
import Heading from '@/components/ui/layout/Heading';
import Text from '@/components/ui/layout/Text';

export default function StepsSection() {
  const t = useTranslations();
  return (
    <PageSection reveal id="how-it-works">
      <Container width="6xl" className="home-steps grid items-center gap-6 rounded-3xl border border-white/10 p-5 sm:p-10 lg:grid-cols-[1fr_1.25fr] lg:gap-16 lg:p-14">
        <div>
          <Heading as="h2" variant="section" className="mb-4">{t('marketing.steps.heading')}</Heading>
          <Text as="p" variant="lead" className="max-w-md text-pretty">{t('marketing.steps.subtitle')}</Text>
        </div>
        <List as="ol" marker="none" spacing="none" className="divide-y divide-white/10">
          {([1, 2, 3] as const).map(num => (
            <li key={num} className="flex gap-4 py-5 first:pt-0 last:pb-0 sm:gap-6">
              <span aria-hidden="true" className="font-mono text-xl font-medium text-lc-green">{String(num).padStart(2, '0')}</span>
              <div>
                <Heading as="h3" variant="card" className="mb-1">{t(`marketing.steps.${num}.title`)}</Heading>
                <Text as="p" variant="muted" className="text-pretty leading-relaxed">{t(`marketing.steps.${num}.desc`)}</Text>
              </div>
            </li>
          ))}
        </List>
      </Container>
    </PageSection>
  );
}
