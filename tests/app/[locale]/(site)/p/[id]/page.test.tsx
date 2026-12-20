import { beforeEach, describe, expect, it, vi } from 'vitest';
import { nip19 } from 'nostr-tools';

const mocks = vi.hoisted(() => ({ author: vi.fn() }));

vi.mock('next/navigation', async (orig) => ({
  ...(await orig<object>()),
  notFound: () => { throw new Error('NEXT_NOT_FOUND'); },
}));
vi.mock('@/services/server/i18n/locale', async () => {
  const { translator: tr } = await import('@tests/support/intl');
  return { serverLocale: async () => ({ locale: 'en', t: tr('en') }) };
});
vi.mock('next-intl/server', async (orig) => {
  const { translator: tr } = await import('@tests/support/intl');
  return { ...(await orig<object>()), getTranslations: async () => tr('en') };
});
vi.mock('@/services/server/viewer/nostr-fetch', async (orig) => ({ ...(await orig<object>()), fetchAuthorForViewer: mocks.author, fetchAuthorNotes: async () => [] }));

import ProfileViewerPage, { generateMetadata } from '@/app/[locale]/(site)/p/[id]/page';

const params = (id: string) => Promise.resolve({ id });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.author.mockResolvedValue(null);
});

describe('the public profile page', () => {
  it('404s an id that is not a profile, in the page and its metadata, without asking the relays', async () => {
    const note = nip19.noteEncode('1'.repeat(64));
    await expect(ProfileViewerPage({ params: params(note) })).rejects.toThrow('NEXT_NOT_FOUND');
    await expect(generateMetadata({ params: params('garbage') })).rejects.toThrow('NEXT_NOT_FOUND');
    expect(mocks.author).not.toHaveBeenCalled();
  });

  it('resolves npub, nprofile and raw profile keys to the same person', async () => {
    const pubkey = 'e'.repeat(64);
    for (const id of [nip19.npubEncode(pubkey), nip19.nprofileEncode({ pubkey, relays: ['wss://nos.lol'] }), pubkey]) {
      await ProfileViewerPage({ params: params(id) });
      expect(mocks.author).toHaveBeenLastCalledWith(pubkey);
    }
    expect(mocks.author).toHaveBeenCalledTimes(3);
  });
});
