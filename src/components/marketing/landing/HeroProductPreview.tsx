import { HERO_CLIPS } from '@/constants/marketing/landing';
import HeroClip from './HeroClip';
import Image from 'next/image';
import { useTranslations } from 'next-intl';

type HeroProductPreviewProps = {
  mobileAlt: string;
};

/**
 * The hero's right column: the phone app looping in a phone frame big enough
 * to read, on its own. The phone is sized off the viewport height so it never
 * pushes the hero past the fold.
 * The desktop clip has its own full-width stage below (`ProductStage`).
 */
export default function HeroProductPreview({ mobileAlt }: HeroProductPreviewProps) {
  const t = useTranslations();
  return (
    <div data-testid="hero-product-preview" className="relative isolate mx-auto flex w-full min-w-0 justify-center max-md:max-w-[390px]">
      <figure className="home-phone">
        <HeroClip {...HERO_CLIPS.mobile} alt={mobileAlt} priority sizes="300px" />
      </figure>
      <div className="home-signal" aria-hidden="true">
        <Image src="/landing/sol.png" alt="" width={36} height={36} />
        <span><strong>{t('marketing.landing.hero.dj')}</strong>{t('marketing.landing.hero.live')}</span>
      </div>
      <div className="home-signal" aria-hidden="true">
        <Image src="/landing/pico.png" alt="" width={36} height={36} />
        <span><strong>{t('marketing.landing.hero.builder')}</strong>{t('marketing.landing.hero.reply')}</span>
      </div>
    </div>
  );
}
