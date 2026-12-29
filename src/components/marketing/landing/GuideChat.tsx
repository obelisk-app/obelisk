'use client';

import { useTranslations } from 'next-intl';
import { CheckIcon, ChevronDownIcon, CopyIcon, ExternalIcon, SparklesIcon } from '@/assets/icons';
import Button from '@/components/ui/buttons/Button';
import Card from '@/components/ui/layout/Card';
import Heading from '@/components/ui/layout/Heading';
import Text from '@/components/ui/layout/Text';
import Link from '@/components/ui/navigation/Link';
import { useGuideChat, type DemoVideo } from '@/hooks/marketing/useGuideChat';

/** A public question for the selected demo. Only a link click leaves Obelisk. */
export default function GuideChat({ video }: { video: DemoVideo }) {
  const t = useTranslations();
  const { question, body, sources, details, copied, error, copyMessage, links } = useGuideChat(video);
  return (
    <Card as="aside" aria-labelledby="guide-chat-title" data-testid="guide-chat" surface="translucent" padding="xl" radius="2xl" className="mt-6 border-white/15 sm:p-6">
      <Text variant="label" size="xs" tone="accent" weight="semibold" className="flex items-center gap-2">
        <SparklesIcon size={18} />{t('marketing.landing.video.ask')}
      </Text>
      <Heading as="h3" id="guide-chat-title" variant="card" className="mt-2 text-pretty leading-snug sm:text-xl">{question}</Heading>
      <div className="mt-5 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:gap-3">
        {links.map(({ id, href }) => (
          <Link key={id} href={href} target="_blank" rel="nofollow noopener noreferrer" data-testid={`ask-${id}`}
            variant="button" buttonVariant="outlinePill" size="sm" className="inline-flex min-h-11 items-center justify-center gap-2">
            {t(`marketing.landing.video.${id}`)}<ExternalIcon size={15} />
          </Link>
        ))}
        <Button onClick={copyMessage} variant="outlinePill" size="sm" tone="accent" data-testid="copy-guide-message"
          className="col-span-2 inline-flex min-h-11 items-center justify-center gap-2 sm:ml-auto">
          {copied ? <CheckIcon /> : <CopyIcon />}
          <span aria-live="polite">{copied ? t('common.copied') : t('marketing.landing.video.copy')}</span>
        </Button>
      </div>
      {error && <Text as="p" role="alert" size="sm" className="mt-3">{t('marketing.landing.video.copyFailed')}</Text>}
      <details ref={details} className="group mt-3 text-sm">
        <summary className="inline-flex min-h-9 cursor-pointer list-none items-center gap-2 rounded text-lc-white hover:text-lc-green focus-visible:outline-lc-green [&::-webkit-details-marker]:hidden">
          {t('marketing.landing.video.preview')}<ChevronDownIcon className="shrink-0 group-open:rotate-180 motion-safe:transition-transform" />
        </summary>
        <Text as="p" variant="muted" className="mt-1">{t('marketing.landing.video.paste')}</Text>
        <Text as="div" data-testid="guide-message" className="mt-2 select-text rounded-xl bg-white/5 p-4 leading-relaxed whitespace-pre-line [overflow-wrap:anywhere]">
          {body}{'\n\n'}{sources.map((url, i) => (
            <span key={url}>{i > 0 && '\n'}<Link href={url} variant="text">{url}</Link></span>
          ))}
        </Text>
      </details>
    </Card>
  );
}
