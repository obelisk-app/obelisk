import CreatorLink from '@/components/marketing/site/CreatorLink';
import Link from '@/components/ui/navigation/Link';
import Card from '@/components/ui/layout/Card';
import Image from 'next/image';
import { useTranslations } from 'next-intl';
import { ASSETS, PITCHES } from '@/constants/media-kit/content';
import { CopyButton } from './CopyButton';
import Section from '@/components/ui/layout/Section';
import Text from '@/components/ui/layout/Text';

/** The pitches (short and long, in the page language) and the downloadable logos and icons. */
export function AboutSections() {
  const t = useTranslations();
  return (
    <>
      {/* About */}
      <Section
        id="about"
        title={t('mediaKit.about')}
        description={t('mediaKit.desc.about')}
      >
        <div className="grid gap-4 md:grid-cols-2">
          {PITCHES.map(({ labelKey, textKey }) => (
            <Card variant="interactive" padding="xl" key={labelKey} className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs uppercase tracking-widest text-lc-green">
                  {t(labelKey)}
                </span>
                <CopyButton text={t(textKey)} />
              </div>
              <Text as="p" size="sm" tone="default">{t(textKey)}</Text>
            </Card>
          ))}
        </div>
        <Text as="p" variant="muted" className="mt-4">
          {t.rich('mediaKit.creatorCredit', { creator: () => <CreatorLink page="project" /> })}
        </Text>
      </Section>

      {/* Logos */}
      <Section
        id="logos"
        title={t('mediaKit.logos')}
        description={t('mediaKit.desc.logos')}
      >
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {ASSETS.map((a) => (
            <Card variant="interactive" padding="none" key={a.src} className="overflow-hidden">
              <div
                className={`${a.bg} flex items-center justify-center p-6 h-48`}
              >
                <Image
                  src={a.src}
                  alt={t(a.labelKey)}
                  width={180}
                  height={180}
                  className="max-h-full max-w-full object-contain"
                  unoptimized
                />
              </div>
              <div className="border-t border-lc-border p-4 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-semibold truncate">
                    {t(a.labelKey)}
                  </div>
                  <div className="text-xs text-lc-muted truncate">
                    {a.src}
                  </div>
                </div>
                <Link
                  href={a.src}
                  download={a.download}
                  variant="button" buttonVariant="pill" size="xs" className="shrink-0"
                >
                  {t('mediaKit.download')}
                </Link>
              </div>
            </Card>
          ))}
        </div>
      </Section>
    </>
  );
}
