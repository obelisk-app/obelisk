import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LocaleProvider, translator } from '@tests/support/intl';
import { setRootLocale } from '@tests/support/root-params';
import Page, { generateMetadata } from '@/app/[locale]/invite/[code]/page';
import { forgetInvite, readStoredInvite } from '@/services/relay/relay-invite-storage';

const router = { replace: vi.fn() };
vi.mock('@/i18n/navigation', async () => (await import('@tests/support/mocks/i18n-navigation')).navigationMock({ useRouter: () => router }));

const code = 'DemoInvite1234567890';
const host = 'lacrypta-relay.obelisk.ar';
const params = Promise.resolve({ code });
afterEach(() => {
  vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.clearAllMocks(); forgetInvite(); setRootLocale(undefined);
});

describe('localized Android invitation page', () => {
  it.each(['en', 'es', 'pt'] as const)('offers three choices in %s and keeps the code out of previews', async locale => {
    setRootLocale(locale);
    const t = translator(locale);
    const props = { params, searchParams: Promise.resolve({ relay: host }) };
    const metadata = await generateMetadata(props);
    expect(JSON.stringify(metadata)).not.toContain(code);
    expect(metadata.referrer).toBe('no-referrer');
    expect(metadata.openGraph?.url).toContain('/r/lacrypta');
    const href = `https://obelisk.ar/${locale}/invite/${code}?relay=${host}`;
    const assign = vi.fn();
    vi.stubGlobal('location', { href, assign });
    vi.stubGlobal('navigator', { userAgent: 'Android', clipboard: { writeText: vi.fn().mockRejectedValue(new Error('denied')) } });
    render(<LocaleProvider initialLocale={locale}>{await Page(props)}</LocaleProvider>);
    expect(screen.getByText(host)).toBeTruthy();
    expect(document.body.innerText ?? document.body.textContent).not.toContain(code);
    expect(screen.getByTestId('invite-open-android').textContent).toBe(t('common.relayInvite.androidOpen'));
    expect(screen.getByTestId('invite-continue-web').textContent).toBe(t('common.relayInvite.continueWeb'));
    expect(screen.getByTestId('invite-copy-link').textContent).toBe(t('common.relayInvite.copyLink'));
    expect(assign).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('invite-open-android'));
    expect(assign).toHaveBeenCalledOnce();
    await act(async () => { fireEvent.click(screen.getByTestId('invite-copy-link')); });
    expect(screen.getByRole('alert').textContent).toBe(t('common.relayInvite.copyFailed'));
    expect(readStoredInvite()).toBeNull();
    expect(router.replace).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('invite-continue-web'));
    expect(router.replace).toHaveBeenCalledWith(`/app?relay=${host}`);
    expect(readStoredInvite()).toMatchObject({ code, review: true, relay: `wss://${host}` });
  });

  it.each([{ relay: [host, host] }, { relay: '' }, { relay: `${host}/sub` }, { relay: host, extra: '1' }])('rejects an ambiguous issuer before any navigation (%#)', async query => {
    const props = { params, searchParams: Promise.resolve(query) };
    expect((await generateMetadata(props)).referrer).toBe('no-referrer');
    render(<LocaleProvider>{await Page(props)}</LocaleProvider>);
    expect(screen.getByText(translator()('common.relayInvite.invalid'))).toBeTruthy();
    expect(readStoredInvite()).toBeNull();
    expect(router.replace).not.toHaveBeenCalled();
  });
});
