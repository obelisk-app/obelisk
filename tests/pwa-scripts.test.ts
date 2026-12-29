import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it, vi } from 'vitest';

const guard = readFileSync('public/pwa-route-guard.js', 'utf8');
const registration = readFileSync('public/pwa-register.js', 'utf8');

describe('static PWA scripts', () => {
  it.each(['/', '/es', '/pt/'])('redirects installed launches at %s without dropping the query or fragment', (pathname) => {
    const replace = vi.fn();
    runInNewContext(guard, { matchMedia: () => ({ matches: true }), window: { navigator: {} }, location: { pathname, search: '?relay=a', hash: '#join', replace } });
    const locale = pathname.match(/es|pt/)?.[0];
    expect(replace).toHaveBeenCalledWith(`${locale ? `/${locale}` : ''}/app?relay=a#join`);
  });
  it.each(['/features', '/es/guides', '/app'])('keeps installed deep links at %s', (pathname) => {
    const replace = vi.fn();
    runInNewContext(guard, { matchMedia: () => ({ matches: true }), window: { navigator: {} }, location: { pathname, replace } });
    expect(replace).not.toHaveBeenCalled();
  });
  it('leaves browser visits on the landing page', () => {
    const replace = vi.fn();
    runInNewContext(guard, { matchMedia: () => ({ matches: false }), window: { navigator: {} }, location: { pathname: '/', replace } });
    expect(replace).not.toHaveBeenCalled();
  });
  it.each(['loading', 'complete'])('registers once when injected during %s', async (readyState) => {
    const update = vi.fn().mockResolvedValue(undefined);
    const register = vi.fn().mockResolvedValue({ update });
    const addEventListener = vi.fn();
    runInNewContext(registration, { navigator: { serviceWorker: { register, addEventListener: vi.fn() } }, document: { readyState }, window: { addEventListener } });
    if (readyState === 'loading') {
      expect(register).not.toHaveBeenCalled();
      expect(addEventListener).toHaveBeenCalledWith('load', expect.any(Function), { once: true });
      addEventListener.mock.calls[0][1]();
    }
    await Promise.resolve();
    expect(register).toHaveBeenCalledExactlyOnceWith('/sw.js', { scope: '/', updateViaCache: 'none' });
    expect(update).toHaveBeenCalledOnce();
  });
  it('keeps the open document through first control, old worker messages and updates', () => {
    const listeners = new Map<string, (event?: unknown) => void>();
    const serviceWorker = { controller: {} as object | null, addEventListener: listeners.set.bind(listeners) };
    const reload = vi.fn();
    const fetch = vi.fn().mockRejectedValue(new Error('offline'));
    const origin = 'https://obelisk.test';
    const urls = [
      '/_next/static/chunks/a.js', '/_next/static/chunks/a.js', '/_next/static/css/b.css', '/fonts/inter.woff2',
      'https://other.test/_next/static/chunks/c.js', '/api/data.js', '/_next/data/build.json', '/sw.js',
      '/_next/static/chunks/d.js?token=private', '/session/x.js', '/storage/file.woff2', '/auth/user.js',
    ];
    runInNewContext(registration, {
      navigator: { serviceWorker }, document: { readyState: 'loading' }, URL, fetch,
      window: { addEventListener: vi.fn(), location: { origin, href: origin + '/es/app', reload },
        performance: { getEntriesByType: () => urls.map(name => ({ name })) } },
      get localStorage() { throw new Error('storage disabled'); },
    });
    const expected = [urls[0], urls[2], urls[3]].map(path => [origin + path, { mode: 'same-origin', cache: 'force-cache' }]);
    for (const version of ['v1', 'v2']) {
      listeners.get('controllerchange')?.();
      listeners.get('message')?.({ data: { type: 'OBELISK_SW_UPDATED', version } });
      expect(fetch.mock.calls).toEqual(expected);
      fetch.mockClear();
    }
    serviceWorker.controller = null;
    listeners.get('controllerchange')?.();
    expect(fetch).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  });
});
