import { describe, expect, it, vi } from 'vitest';
import { translator } from '@tests/support/intl';
import { setRootLocale } from '@tests/support/root-params';

vi.mock('next/font/local', () => ({
  default: () => ({ className: 'inter' }),
}));

import LocaleLayout, { generateMetadata } from '@/app/[locale]/layout';
import { siteJsonLd } from '@/utils/seo/site';

/** Metadata for a request whose `[locale]` segment is `locale`. */
const at = (locale: string) => {
  setRootLocale(locale);
  return generateMetadata();
};

describe('root social metadata', () => {
  it('a fallback card for pages with none of their own (a 404): site copy, the X account, the landing page\'s card', async () => {
    const metadata = await at('pt');
    expect(metadata.openGraph).toMatchObject({ title: translator('pt')('seo.site.title'), siteName: 'Obelisk' });
    const [image] = (metadata.openGraph as { images: Array<{ url: string }> }).images;
    expect(image).toMatchObject({ width: 1200, height: 630, type: 'image/png' });
    expect(image.url).toMatch(/^https:\/\/obelisk\.ar\/og\/cards\/pt\/home\.png\?v=/);
    expect(metadata.twitter).toMatchObject({ card: 'summary_large_image', site: '@obelisk_ar', creator: '@obelisk_ar' });
  });

  it.each(['en', 'es', 'pt'])('credits Obelisk in %s independently of the featured communities', async locale => {
    const metadata = await at(locale);
    expect(metadata.authors).toEqual([{ name: 'Obelisk', url: 'https://obelisk.ar' }]);
    expect(metadata.creator).toBe('Obelisk');
    expect(metadata.publisher).toBe('Obelisk');
    expect(metadata.keywords).not.toContain('La Crypta');
  });

  it('follows the URL language rather than one baked-in default', async () => {
    const metadata = await at('pt');
    expect(metadata.description).toBe(translator('pt')('seo.site.description'));
    expect((metadata.openGraph as { locale?: string }).locale).toBe('pt_BR');
    expect((metadata.openGraph as { alternateLocale?: string[] }).alternateLocale).not.toContain('pt_BR');
  });

  it('sets no canonical, so no page inherits "/" as its own', async () => {
    const metadata = await at('es');
    expect(metadata.alternates).toBeUndefined();
  });

  it('writes the JSON-LD descriptions and inLanguage in the page language', () => {
    const graph = siteJsonLd(translator('es'), 'es')['@graph'] as Array<Record<string, unknown>>;
    const site = graph.find((n) => n['@type'] === 'WebSite')!;
    expect(site.inLanguage).toBe('es');
    expect(site.description).toBe(translator('es')('seo.site.jsonLd.websiteDescription'));
    expect(site.url).toBe('https://obelisk.ar/es');
    expect(site['@id']).toBe('https://obelisk.ar/es#website');
  });

  it('describes the site and its publisher on every page, and the app only on the landing page', () => {
    const graph = siteJsonLd(translator('en'), 'en')['@graph'] as Array<Record<string, unknown>>;
    expect(graph.map((n) => n['@type'])).toEqual(['WebSite', 'Organization']);
    const org = graph[1];
    expect(org).toMatchObject({ '@id': 'https://obelisk.ar/#organization', name: 'Obelisk', logo: 'https://obelisk.ar/icon-512.png' });
    expect(graph[0].publisher).toEqual({ '@id': org['@id'] });
  });

  it('leaves indexing to each page: no index/follow tag, only Google preview allowances', async () => {
    const robots = (await at('en')).robots as Record<string, unknown>;
    expect(robots.index).toBeUndefined();
    expect(robots.follow).toBeUndefined();
    expect(robots.googleBot).toMatchObject({ 'max-image-preview': 'large' });
  });

  it('a segment that is not a language: English metadata (so its 404 has a title), and the layout 404s', async () => {
    const metadata = await at('dev');
    expect(metadata.description).toBe(translator('en')('seo.site.description'));
    setRootLocale('fr');
    await expect(LocaleLayout({ children: null })).rejects.toThrow('NEXT_HTTP_ERROR_FALLBACK;404');
    // A supported locale renders without a request scope, so public pages can prerender.
    setRootLocale('es');
    const layout = await LocaleLayout({ children: null });
    expect(layout.type).toBe('html');
    expect(layout.props.lang).toBe('es');
  });
});
