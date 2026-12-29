import Image from 'next/image';
import { useTranslations } from 'next-intl';
import { BookIcon, ChevronDownIcon, ChevronRightIcon, ExternalIcon, KeyIcon, LayersIcon, LockIcon, PaletteIcon, TerminalIcon, UsersIcon, ZapIcon } from '@/assets/icons';
import Container from '@/components/ui/layout/Container';
import Heading from '@/components/ui/layout/Heading';
import PageSection from '@/components/ui/layout/PageSection';
import Text from '@/components/ui/layout/Text';
import Link from '@/components/ui/navigation/Link';
import { TECH_STACK } from '@/constants/marketing/landing';
import { guidePath } from '@/utils/guides/guide-urls';

const SYMBOLS = {
  nip29: <UsersIcon size={22} />,
  nip17: <LockIcon size={22} />,
  zaps: <ZapIcon size={22} />,
  nostrWot: <Image src="/nostr-wot-logo.svg" alt="" width={24} height={24} />,
  nostrTools: <KeyIcon size={22} />,
  nextjs: <TerminalIcon size={22} />,
  zustand: <LayersIcon size={22} />,
  tailwind: <PaletteIcon size={22} />,
};

/** The complete list stays in the document and opens without JavaScript. */
export default function StackSection() {
  const t = useTranslations();
  return (
    <PageSection id="stack">
      <Container width="6xl">
        <details className="group/stack border-y border-white/15">
          <summary className="cursor-pointer list-none rounded-lg py-5 focus-visible:outline-2 focus-visible:outline-lc-green [&::-webkit-details-marker]:hidden">
            <Heading as="h2" className="flex items-center gap-4 text-lc-white">
              <LayersIcon size={26} className="shrink-0 text-lc-green" />
              <span className="flex flex-1 flex-wrap items-baseline gap-x-5 gap-y-1">
                <span className="text-xl font-semibold tracking-tight">{t('marketing.stack.heading')}</span>
                <Text variant="muted">{t('marketing.stack.subtitle')}</Text>
              </span>
              <ChevronDownIcon size={22} className="shrink-0 text-lc-green group-open/stack:rotate-180 motion-safe:transition-transform" />
            </Heading>
          </summary>
          <div className="grid gap-x-10 md:grid-cols-2">
            {TECH_STACK.map(tech => (
              <Link key={tech.id} href={tech.href} target="_blank"
                className="group flex min-w-0 items-center gap-4 rounded-xl px-2 py-3 text-lc-white hover:bg-white/5 focus-visible:bg-white/5">
                <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-xl bg-lc-green/10 text-lc-green">{SYMBOLS[tech.id]}</span>
                <span className="min-w-0 flex-1">
                  <Text weight="semibold" className="group-hover:text-lc-green">{tech.name}</Text>
                  <Text variant="muted" className="block">{t(`marketing.stack.item.${tech.id}`)}</Text>
                </span>
                <ExternalIcon className="shrink-0 opacity-60 group-hover:opacity-100" />
              </Link>
            ))}
          </div>
          <Link href={guidePath('how-obelisk-works')} prefetch={false} variant="text" className="my-3 inline-flex min-h-11 items-center gap-2 rounded-lg text-sm font-medium">
            <BookIcon size={18} />{t('marketing.stack.guide')}<ChevronRightIcon />
          </Link>
        </details>
      </Container>
    </PageSection>
  );
}
