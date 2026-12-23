import type { Locale } from '@/i18n';
import type { Translate } from '@/i18n/keys';
import type { Guide } from '@/services/guides/guides';
import { guidePath } from '@/utils/guides/guide-urls';
import { cardFooter } from './cards';
import { SITE_NAME } from '@/constants/seo/page';

/**
 * Type sizes for the 1200x630 preview cards, picked from the text's length
 * so a long title wraps inside the card instead of running off it. The page
 * cards are `src/components/seo/OgCard.tsx`, the guide cards
 * `src/components/guides/article/GuideOgCard.tsx`.
 */

/** A page card's title size: smaller as the title grows. */
export function cardTitleSize(title: string): number {
  if (title.length <= 16) return 86;
  if (title.length <= 32) return 66;
  if (title.length <= 52) return 56;
  if (title.length <= 80) return 48;
  return 44;
}

export type GuideCardProps = {
  label: string; title: string; subtitle: string; titleSize: number; art: string; readTime: string; footer: string;
};

/** Give the second half of a compound headline its own line. Keep the SEO paragraph in metadata. */
export function guideCardProps(t: Translate, locale: Locale, guide: Guide | null, minutes: number | null): GuideCardProps {
  const headline = guide?.frontmatter.title ?? SITE_NAME;
  const split = headline.indexOf(': ');
  const title = split < 0 ? headline : headline.slice(0, split);
  const subtitle = split < 0 ? '' : headline.slice(split + 2);
  return {
    label: t('seo.card.label.guide'),
    title,
    subtitle,
    titleSize: title.length <= 24 ? 88 : title.length <= 40 ? 74 : 56,
    art: guide?.frontmatter.heroComponent ?? '',
    readTime: minutes ? `${minutes} ${t('guides.article.readTime')}` : '',
    footer: cardFooter(locale, guidePath()),
  };
}
