import { describe, expect, it } from 'vitest';
import type { Guide } from '@/services/guides/guides';
import { translator } from '@tests/support/intl';
import { cardTitleSize, guideCardProps } from '@/utils/seo/card-layout';

describe('page card title size', () => {
  it('steps down as the title grows', () => {
    expect(cardTitleSize('x'.repeat(16))).toBe(86);
    expect(cardTitleSize('x'.repeat(32))).toBe(66);
    expect(cardTitleSize('x'.repeat(33))).toBe(56);
    expect(cardTitleSize('x'.repeat(52))).toBe(56);
    expect(cardTitleSize('x'.repeat(80))).toBe(48);
    expect(cardTitleSize('x'.repeat(81))).toBe(44);
  });
});

describe('guide card props', () => {
  const guide = {
    slug: 'g',
    frontmatter: { title: 'Vesta: asentamientos y comercio', description: 'plain', seoDescription: 'for search', heroComponent: 'vesta', tags: ['a', 'b'] },
    content: '',
  } as unknown as Guide;

  it('pairs a compound headline with its hero and localized reading time, leaving out SEO copy and tags', () => {
    const t = translator('es');
    expect(guideCardProps(t, 'es', guide, 5)).toEqual({
      label: t('seo.card.label.guide'),
      title: 'Vesta', subtitle: 'asentamientos y comercio', titleSize: 88,
      art: 'vesta', readTime: '5 min de lectura',
      footer: 'obelisk.ar/es/guides',
    });
  });

  it.each([[24, 88], [25, 74], [40, 74], [41, 56]])('keeps the full %i-character headline at %ipx', (length, titleSize) => {
    const title = 'x'.repeat(length);
    const article = { ...guide, frontmatter: { ...guide.frontmatter, title } };
    expect(guideCardProps(translator('en'), 'en', article, 2)).toMatchObject({ title, titleSize, subtitle: '' });
  });

  it('still draws a card for a missing guide', () => {
    expect(guideCardProps(translator('en'), 'en', null, null)).toMatchObject({ title: 'Obelisk', readTime: '', footer: 'obelisk.ar/guides' });
  });
});
