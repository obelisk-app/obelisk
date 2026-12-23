import { render, screen, within } from '@testing-library/react';
import { expect, it } from 'vitest';
import ReleaseNotes from '@/components/settings/releases/ReleaseNotes';
import { WEB_RELEASES } from '@/constants/settings/releases';
import { LocaleProvider, translator } from '@tests/support/intl';

it('uses distinct production revisions and at most one draft above them', () => {
  const versions = WEB_RELEASES.map(entry => entry.version);
  expect(new Set(versions).size).toBe(versions.length);
  for (const [i, release] of WEB_RELEASES.entries()) {
    expect(release.changes.length).toBeGreaterThan(0);
    if (release.status === 'planned') {
      expect(i).toBe(0);
      expect(release.version).toBe('next');
    } else expect(release.version).toMatch(/^[0-9a-f]{8}$/);
  }
});

it.each(['en', 'es', 'pt'] as const)('renders every title, status and improvement in %s', locale => {
  render(<LocaleProvider initialLocale={locale}><ReleaseNotes /></LocaleProvider>);
  const t = translator(locale);
  const cards = screen.getAllByRole('article');
  expect(cards).toHaveLength(WEB_RELEASES.length);
  WEB_RELEASES.forEach(({ title, status, changes }, index) => {
    const card = cards[index];
    expect(card).toHaveTextContent(t(`settings.releases.${title}`));
    expect(card).toHaveTextContent(t(`settings.releases.${status}`));
    expect(within(card).getAllByRole('listitem').map(li => li.textContent))
      .toEqual(changes.map(change => t(`settings.releases.${change}`)));
  });
});
