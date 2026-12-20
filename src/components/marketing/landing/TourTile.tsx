import Card from '@/components/ui/layout/Card';
import { useLocale, useTranslations } from 'next-intl';
import { landingMedia } from '@/utils/marketing/landing-media';
import Image from 'next/image';
import Link from '@/components/ui/navigation/Link';
import Heading from '@/components/ui/layout/Heading';
import Text from '@/components/ui/layout/Text';
import { ChevronRightIcon } from '@/assets/icons';

/**
 * One device tile of the landing's product preview: a lit stage the real
 * screenshot rises out of (a browser window, a phone), cropped by the stage's
 * bottom edge, the copy below, the whole tile a link to its tour page.
 */
export default function TourTile({ device }: { device: 'desktop' | 'mobile' }) {
  const t = useTranslations();
  const locale = useLocale();
  return (
    <Card variant="interactive" padding="none" asChild>
      <Link
        href={`/${device}`}
        variant="card"
        className="home-tour group flex flex-col overflow-hidden focus-visible:ring-2 focus-visible:ring-lc-green"
        data-testid={`landing-preview-${device}`}
      >
        <div className="relative h-64 sm:h-72 overflow-hidden border-b border-lc-border bg-[radial-gradient(ellipse_at_50%_115%,rgba(180,249,83,0.18)_0%,rgba(180,249,83,0.04)_45%,transparent_70%)]">
          {device === 'desktop' ? (
            <figure className="absolute left-8 top-10 w-[125%] sm:w-[118%] overflow-hidden rounded-t-xl border border-b-0 border-lc-border bg-lc-dark shadow-2xl shadow-black/60 transition-transform duration-500 ease-out group-hover:-translate-y-2">
              <div aria-hidden="true" className="flex items-center gap-1.5 border-b border-lc-border bg-lc-black px-3 py-2">
                <span className="size-2 rounded-full bg-lc-border" />
                <span className="size-2 rounded-full bg-lc-border" />
                <span className="size-2 rounded-full bg-lc-border" />
              </div>
              <Image
                src={landingMedia('/landing/desktop-end.png', locale)}
                alt={t(`marketing.landing.preview.${device}.alt`)}
                width={1360}
                height={850}
                className="block h-auto w-full"
                sizes="(max-width: 768px) 110vw, 640px"
              />
            </figure>
          ) : (
            <figure className="absolute left-1/2 top-10 w-48 sm:w-52 -translate-x-1/2 overflow-hidden rounded-t-[2rem] border-[6px] border-b-0 border-lc-dark bg-lc-black shadow-2xl shadow-black/60 ring-1 ring-lc-green/20 transition-transform duration-500 ease-out group-hover:-translate-y-2">
              <span aria-hidden="true" className="absolute left-1/2 top-1.5 z-10 h-1 w-12 -translate-x-1/2 rounded-full bg-lc-black/90" />
              <Image
                src={landingMedia('/landing/mobile-chat.png', locale)}
                alt={t(`marketing.landing.preview.${device}.alt`)}
                width={412}
                height={916}
                className="block h-auto w-full"
                sizes="210px"
              />
            </figure>
          )}
        </div>
        <div className="relative h-0">
          <span className="absolute bottom-4 left-5 rounded-full border border-white/15 bg-lc-black/95 px-3 py-1 text-xs font-semibold text-lc-green">
            {t(`marketing.landing.preview.${device}.badge`)}
          </span>
        </div>
        <div className="flex-1 p-5 lg:p-7">
          <div className="flex items-center justify-between gap-3">
            <Heading as="h3" className="text-xl font-bold tracking-tight text-lc-white lg:text-2xl">
              {t(`marketing.landing.preview.${device}.title`)}
            </Heading>
            <span className="home-card-arrow" aria-hidden="true"><ChevronRightIcon size={18} /></span>
          </div>
          <Text as="p" variant="muted" className="mt-2 text-pretty leading-relaxed md:text-base">
            {t(`marketing.landing.preview.${device}.desc`)}
          </Text>
          <span className="sr-only">{t(`marketing.landing.preview.${device}.cta`)}</span>
        </div>
      </Link>
    </Card>
  );
}
