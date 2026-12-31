import { fireEvent, render, screen, within } from '@testing-library/react';
import { expect, it } from 'vitest';
import ReleaseNotes from '@/components/settings/releases/ReleaseNotes';
import { WEB_RELEASES } from '@/constants/settings/releases';
import { LocaleProvider, translator } from '@tests/support/intl';

it('lists the settings tools and sign-out separately from the earlier media release', () => {
  const published = WEB_RELEASES.filter(entry => entry.status === 'available');
  const index = published.findIndex(entry => entry.version === 'ad760dd2');
  expect(index).toBeGreaterThanOrEqual(0);
  expect(published[index]).toMatchObject({
    title: 'settingsTools',
    changes: ['searchControls', 'individualColors', 'storedData', 'accountLogout'],
  });
  expect(published[index + 1].version).toBe('204b0c88');
});

it('keeps the reading and discovery release next to the earlier channel fixes', () => {
  const published = WEB_RELEASES.filter(entry => entry.status === 'available');
  const index = published.findIndex(entry => entry.version === '191feb00');
  expect(index).toBeGreaterThanOrEqual(0);
  expect(published[index]).toMatchObject({
    title: 'readingAndDiscovery',
    changes: ['savedFeed', 'noteContext', 'publicLikes', 'dmFollowing', 'peopleLookup', 'publicImages', 'publicationTopics', 'guideQuestions'],
  });
  expect(published[index + 1].version).toBe('b3bb8585');
});

it('lists the channel, feed and voice fixes separately from the Public visitor release', () => {
  const published = WEB_RELEASES.filter(entry => entry.status === 'available');
  const fixes = published.findIndex(entry => entry.version === 'b3bb8585');
  expect(fixes).toBeGreaterThanOrEqual(0);
  expect(published[fixes].changes).toEqual(['readRecovery', 'alertTarget', 'partialFeed', 'hostedCall']);
  expect(published[fixes + 1]).toMatchObject({ version: '01e744f0', changes: ['visitorAccess', 'visitorContact'] });
  expect(published[fixes + 2].version).toBe('44e214cf');
});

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
    const heading = within(card).getByRole('heading', { name: t(`settings.releases.${title}`) });
    expect(heading.closest('details')?.open).toBe(index === 0);
    if (index !== 0) fireEvent.click(heading);
    expect(heading.closest('details')?.open).toBe(true);
    expect(within(card).getAllByRole('listitem').map(li => li.textContent))
      .toEqual(changes.map(change => t(`settings.releases.${change}`)));
  });
});
