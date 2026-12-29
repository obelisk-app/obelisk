import { useRef } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import type { LANDING_VIDEOS } from '@/constants/marketing/videos';
import { useCopyToClipboard } from '@/hooks/common/useCopyToClipboard';
import { guidePath } from '@/utils/guides/guide-urls';
import { localizedPath } from '@/utils/seo/alternates';

export type DemoVideo = (typeof LANDING_VIDEOS)[number];

export function useGuideChat(video: DemoVideo) {
  const t = useTranslations();
  const locale = useLocale();
  const details = useRef<HTMLDetailsElement>(null);
  const { copy, copied, error } = useCopyToClipboard(4000);
  const question = t(`marketing.landing.video.questions.${video}`);
  const body = `${question}\n${t('marketing.landing.video.instructions')}`;
  // Only send published guides, even from a preview. Never forward the visitor's URL or session.
  const sources = ['what-is-obelisk', 'how-obelisk-works'].map(slug => `https://obelisk.ar${localizedPath(locale, guidePath(slug))}`);
  const message = `${body}\n\n${sources.join('\n')}`;
  const query = encodeURIComponent(message);
  const copyMessage = async () => {
    if (!await copy(message) && details.current) details.current.open = true;
  };
  return {
    question, body, sources, details, copied, error, copyMessage,
    links: [
      { id: 'chatgpt', href: `https://chatgpt.com/?q=${query}` },
      { id: 'claude', href: `https://claude.ai/new?q=${query}` },
    ] as const,
  };
}
