/**
 * JSON-LD nodes, in the page's language, with absolute canonical URLs.
 *
 * The site, app and guides share Obelisk's organization ID. Guides also
 * include the author's details for consumers that read the article alone.
 * Each type carries what Google requires of it; `scripts/seo/lib/jsonld.ts`
 * checks the rendered pages against the same rules.
 */

import type { Locale } from '@/i18n';
import { absoluteUrl } from './alternates';
import { SITE_URL, HREFLANG } from '@/constants/seo/alternates';
import { SCHEMA, ORGANIZATION_ID } from '@/constants/seo/jsonld';
import { SITE_NAME } from '@/constants/seo/page';
import { INSTAGRAM_ACCOUNT, X_ACCOUNT } from '@/constants/marketing/social';

type Node = Record<string, unknown>;

export function organizationNode(): Node {
  return {
    '@type': 'Organization',
    '@id': ORGANIZATION_ID,
    name: SITE_NAME,
    alternateName: 'obelisk-app',
    url: SITE_URL,
    logo: `${SITE_URL}/icon-512.png`,
    founder: { '@type': 'Person', name: 'Fabricio Acosta', url: 'https://www.fabriok.ar' }, // i18n-exempt: founder's name
    sameAs: [
      'https://github.com/obelisk-app',
      'https://www.crunchbase.com/organization/obelisk-66be',
      X_ACCOUNT.href,
      INSTAGRAM_ACCOUNT.href,
    ],
  };
}

/** The `@id` of the site in one language: `https://obelisk.ar/#website`, `https://obelisk.ar/es#website`. */
export function websiteId(locale: Locale): string {
  const home = absoluteUrl(locale, '/');
  return `${home === SITE_URL ? `${SITE_URL}/` : home}#website`;
}

/** The site in one language: its home URL is that language's home. */
export function websiteNode(locale: Locale, description: string): Node {
  const home = absoluteUrl(locale, '/');
  return {
    '@type': 'WebSite',
    '@id': websiteId(locale),
    url: home,
    name: SITE_NAME,
    description,
    inLanguage: HREFLANG[locale],
    publisher: { '@id': ORGANIZATION_ID },
  };
}

/**
 * The app itself, on the landing page only. Free, runs in any browser. No
 * rating or review: Google shows the software rich result only with one,
 * and ours would have to be invented.
 */
export function webApplicationNode(locale: Locale, description: string): Node {
  return {
    '@context': SCHEMA,
    '@type': 'WebApplication',
    '@id': `${SITE_URL}/#app`,
    name: SITE_NAME,
    url: absoluteUrl(locale, '/'),
    description,
    inLanguage: HREFLANG[locale],
    applicationCategory: 'CommunicationApplication',
    operatingSystem: 'Any',
    image: `${SITE_URL}/icon-512.png`,
    isAccessibleForFree: true,
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    author: { '@id': ORGANIZATION_ID },
    publisher: { '@id': ORGANIZATION_ID },
  };
}

/** FAQPage from the questions and answers exactly as the page shows them. */
export function faqJsonLd(items: ReadonlyArray<{ question: string; answer: string }>): Node {
  return {
    '@context': SCHEMA,
    '@type': 'FAQPage',
    mainEntity: items.map((item) => ({
      '@type': 'Question',
      name: item.question,
      acceptedAnswer: { '@type': 'Answer', text: item.answer },
    })),
  };
}

/** A breadcrumb trail, home first; every step but the last links somewhere. */
export function breadcrumbJsonLd(items: ReadonlyArray<{ name: string; url: string }>): Node {
  return {
    '@context': SCHEMA,
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: item.name,
      item: item.url,
    })),
  };
}

/** A page that lists other pages (the guides index), with the list itself. */
export function collectionJsonLd(p: {
  locale: Locale;
  url: string;
  name: string;
  description: string;
  items: ReadonlyArray<{ name: string; url: string }>;
}): Node {
  return {
    '@context': SCHEMA,
    '@type': 'CollectionPage',
    name: p.name,
    description: p.description,
    url: p.url,
    inLanguage: HREFLANG[p.locale],
    isPartOf: { '@id': websiteId(p.locale) },
    mainEntity: {
      '@type': 'ItemList',
      itemListElement: p.items.map((item, i) => ({ '@type': 'ListItem', position: i + 1, name: item.name, url: item.url })),
    },
  };
}
