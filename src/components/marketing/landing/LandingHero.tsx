import Link from '@/components/ui/navigation/Link';
import Container from '@/components/ui/layout/Container';
import { useTranslations } from 'next-intl';
import HeroProductPreview from './HeroProductPreview';
import { LogInIcon } from '@/assets/icons';
import GitHubMark from '@/assets/brand/GitHubMark';
import Heading from '@/components/ui/layout/Heading';
import Text from '@/components/ui/layout/Text';

export default function LandingHero() {
  const t = useTranslations();
  return (
    <section
      data-testid="landing-hero"
      className="home-intro relative flex flex-col justify-center overflow-hidden px-5"
    >
      <Container width="6xl" className="relative z-10 grid w-full items-center gap-12 md:grid-cols-[1.2fr_1fr]">
        <div className="flex min-w-0 flex-col items-center text-center md:items-start md:text-left">
          <span className="home-kicker">{t('marketing.hero.eyebrow')}</span>
          <Heading as="h1" className="my-6 font-extrabold">
            <span>{t('marketing.hero.title')}</span>{' '}
            <span className="lc-shine-text block">{t('marketing.hero.titleHighlight')}</span>
          </Heading>
          <Text as="p" size="base" tone="default" className="max-w-lg text-pretty leading-relaxed text-lc-white/85 lg:text-xl">
            {t('marketing.hero.subtitle')}
          </Text>
          <div className="mt-7 flex flex-wrap justify-center gap-3">
            <Link href="/app" prefetch={false} variant="button" buttonVariant="pill" size="lg">
              <LogInIcon size={18} strokeWidth={2.5} />
              {t('marketing.hero.launchApp')}
            </Link>
            <Link
              href="https://github.com/obelisk-app/obelisk"
              target="_blank"
              variant="button" buttonVariant="pillSecondary" size="lg"
            >
              <GitHubMark width="18" height="18" />
              {t('marketing.hero.github')}
            </Link>
          </div>
          <Text as="p" variant="muted" className="mt-4 text-sm">{t('marketing.hero.trustLine')}</Text>
        </div>

        <HeroProductPreview
          mobileAlt={t('marketing.landing.hero.mobileVideoAlt')}
        />
      </Container>
    </section>
  );
}
