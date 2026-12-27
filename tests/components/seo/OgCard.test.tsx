import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import OgCard from '@/components/seo/OgCard';
import OgArt from '@/assets/illustrations/seo/OgArt';
import type { OgIconName } from '@/utils/seo/cards';
import { PAGE_CARDS } from '@/constants/seo/cards';

const ICONS: OgIconName[] = [...(Object.keys(PAGE_CARDS) as OgIconName[]), 'note', 'relay', 'tag'];

describe('the page preview card', () => {
  it('shows the label, title, description and address it is given', () => {
    const html = renderToStaticMarkup(OgCard({ label: 'Guide', title: 'A title', subtitle: 'A line under it', footer: 'obelisk.ar/x', detail: 'Byline', icon: 'landing' }));
    for (const text of ['Guide', 'A title', 'A line under it', 'Byline', 'obelisk.ar/x']) expect(html).toContain(text);
  });

  it('sets the title smaller as it grows', () => {
    const size = (title: string) => Number(/font-size:(\d+)px;font-weight:800;letter-spacing:-1.2px/.exec(
      renderToStaticMarkup(OgCard({ label: 'L', title, subtitle: '', detail: '', footer: '', icon: 'app' })),
    )?.[1]);
    expect(size('short')).toBe(86);
    expect(size('x'.repeat(90))).toBe(44);
  });

  // Check the styles before Satori: a synchronous layout loop would also block Vitest's timeout.
  it.each(['note', 'tag', 'relay'] as const)('wraps both live %s text fields without balancing', (icon) => {
    const html = renderToStaticMarkup(OgCard({ icon, label: 'L', title: '🌱', subtitle: 'A', detail: '', footer: '' }));
    expect(html).not.toContain('text-wrap:balance');
    expect(html.match(/text-wrap:wrap/g)).toHaveLength(2);
  });

  it('has a drawing for every page that has a card', () => {
    const portraits = new Set<string>();
    for (const name of ICONS) {
      const html = renderToStaticMarkup(OgArt({ name }));
      expect(html, name).toMatch(/^<svg width="330" height="330" viewBox="0 0 320 320">/);
      portraits.add(html);
    }
    expect(portraits.size).toBe(ICONS.length);
  });

  it('never passes an untrusted image URL to the renderer', () => {
    const html = renderToStaticMarkup(OgCard({ label: 'L', title: 'Text', subtitle: '', detail: '', footer: '', icon: 'note', picture: 'https://cdn.example/u.jpg' }));
    expect(html).not.toContain('cdn.example');
    expect(html).toContain(renderToStaticMarkup(<OgArt name="note" />));
  });
});
