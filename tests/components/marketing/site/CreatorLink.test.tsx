import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { LocaleProvider } from '@tests/support/intl';
import FeaturedSection from '@/components/marketing/landing/FeaturedSection';
import Footer from '@/components/marketing/site/Footer';
import { AboutSections } from '@/app/[locale]/(site)/media-kit/kit/AboutSections';

describe('public creator credits', () => {
  it.each([
    ['en', 'en', '/about', '/', '/projects/obelisk', 'Created by'],
    ['es', 'es', '/es/perfil', '/es', '/es/proyectos/obelisk', 'Creado por'],
    ['pt', 'en', '/about', '/', '/projects/obelisk', 'Criado por'],
  ] as const)('renders direct portfolio links in the initial %s HTML', (locale, language, profile, home, project, credit) => {
    const html = renderToStaticMarkup(
      <LocaleProvider initialLocale={locale}>
        <FeaturedSection />
        <AboutSections />
        <Footer />
      </LocaleProvider>,
    );
    const doc = new DOMParser().parseFromString(html, 'text/html');
    for (const [section, path] of [['#featured', profile], ['footer', home], ['#about', project]]) {
      const links = doc.querySelectorAll(`${section} a[href^="https://www.fabriok.ar/"]`);
      expect(links, section).toHaveLength(1);
      expect(links[0].textContent).toBe('Fabricio Acosta');
      expect(links[0].getAttribute('href')).toBe(`https://www.fabriok.ar${path}`);
      expect(links[0].getAttribute('hreflang')).toBe(language);
      expect(links[0].getAttribute('rel') ?? '').not.toMatch(/\b(nofollow|sponsored|ugc)\b/i);
    }
    expect(doc.querySelector('#about')?.textContent).toContain(`${credit} Fabricio Acosta`);
    expect(doc.querySelector('#featured a[href^="https://www.labitconf.com/agenda?"]')).not.toBeNull();
  });
});
