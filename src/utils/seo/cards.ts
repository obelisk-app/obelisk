/**
 * What goes on a preview card, as data: the card components
 * (`src/components/seo/OgCard.tsx`, `ProfileOgCard.tsx`) draw it; a site
 * page's card text is built here from its `seo` copy, a live page's by the
 * loaders in `src/services/server/og/og-cards.ts`.
 */

import type { Locale } from '@/i18n';
import type { MessageKey, Translate } from '@/i18n/keys';
import { localizedPath } from './alternates';
import { PAGE_CARDS } from '@/constants/seo/cards';

export type PageCard = keyof typeof PAGE_CARDS;
export type OgIconName = PageCard | 'note' | 'tag' | 'relay';

export type OgCardProps = {
  label: string;
  title: string;
  subtitle: string;
  footer: string;
  detail: string;
  icon: OgIconName;
  /** A server-normalized portrait or a bundled logo, never a remote URL. */
  picture?: string | null;
};

export type ProfileCardProps = Omit<OgCardProps, 'icon' | 'detail'> & {
  picture: string | null;
  initial: string;
  identity: string;
  titleSize: number;
};

/**
 * A live card's text, and whether the relays answered with what it shows
 * (`found: false`: drawn from what the URL says, so it is cached briefly).
 */
export type LiveCard<P> = { props: P; found: boolean };

/** "obelisk.ar/es/help": the page's address, as the card's footer. */
export function cardFooter(locale: Locale, path: string): string {
  const p = localizedPath(locale, path);
  return `obelisk.ar${p === '/' ? '' : p}`; // i18n-exempt: the site's domain
}

/** The page label names the section. The rest of the headline has room to breathe at chat size. */
export function pageCardProps(t: Translate, locale: Locale, page: PageCard): OgCardProps {
  const { copy, path } = PAGE_CARDS[page];
  const title = t(`seo.${copy}.title` as MessageKey).replace(/^[^:]+: /, '');
  return {
    label: t(`seo.card.label.${page}` as MessageKey),
    title: title.charAt(0).toLocaleUpperCase(locale) + title.slice(1),
    subtitle: '',
    detail: t('marketing.hero.eyebrow'),
    footer: cardFooter(locale, path),
    icon: page,
  };
}
