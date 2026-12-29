import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const sw = readFileSync(join(process.cwd(), 'public/sw.js'), 'utf8');

describe('service worker cache policy', () => {
  it('caches only safe same-origin app shell and static assets', () => {
    expect(sw).toContain("const CACHE_VERSION = 'obelisk-v9-localized-shell-cache'");
    expect(sw).toContain("const STATIC_CACHE = `${CACHE_VERSION}:static`");
    expect(sw).toContain("const SHELL_CACHE = `${CACHE_VERSION}:shell`");
    expect(sw).toContain("const APP_SHELL_KEY = '/app'");
    expect(sw).toContain("url.pathname.startsWith('/_next/static/')");
    expect(sw).toContain("url.pathname === '/manifest.webmanifest'");
    expect(sw).toContain('PUBLIC_ASSET_RE.test(url.pathname)');
    expect(sw).toContain("request.mode === 'navigate'");
    expect(sw).toContain('isAppShellNavigation(url)');
  });

  it('does not cache auth/session/storage/API routes or non-GET traffic', () => {
    expect(sw).toContain("if (request.method !== 'GET') return true");
    expect(sw).toContain('if (!sameOrigin(url)) return true');
    expect(sw).toContain("if (url.pathname === '/sw.js') return true");
    expect(sw).toContain("if (url.pathname.startsWith('/_next/data/')) return true");
    expect(sw).toContain('const BYPASS_PATH_RE = /(?:^|\\/)(?:api|auth|session|storage)(?:\\/|$)/i');
    expect(sw).not.toMatch(/\blocalStorage\./);
    expect(sw).not.toMatch(/\bindexedDB\./);
  });

  it('uses cache-first assets and network-first navigation fallback', () => {
    expect(sw).toContain('event.waitUntil(fetchAndCache(event.request, cache).catch(() => undefined))');
    expect(sw).toContain('const response = await fetch(event.request)');
    expect(sw).toContain('await putIfCacheable(cache, shellKey, response)');
    expect(sw).toContain('const cached = await cache.match(shellKey) || await caches.match(shellKey)');
  });

  it.each(['/app', '/es/app', '/pt/app'])('primes %s before claiming clients without asking any tab to reload', async (path) => {
    const origin = 'https://obelisk.test';
    const postMessage = vi.fn();
    const matchAll = vi.fn(async () => [
      { url: `${origin}/pt/`, postMessage }, { url: `${origin}${path}?relay=example.test#secret`, postMessage },
    ]);
    const claim = vi.fn();
    const skipWaiting = vi.fn();
    const listeners = new Map<string, (event: { waitUntil: (work: Promise<void>) => void }) => void>();
    const self = { location: { origin }, clients: { matchAll, claim }, skipWaiting, addEventListener: listeners.set.bind(listeners) };
    const put = vi.fn();
    const caches = { keys: async () => ['unrelated', 'obelisk-v1:static'], delete: vi.fn(),
      open: async (name: string) => ({ match: async () => undefined, put: (key: string) => put(name, key) }) };
    const fetch = vi.fn(async (key: string) => {
      if (key === '/icon-512.png') throw new Error('missing icon');
      return new Response('fixture');
    });
    new Function('self', 'caches', 'fetch', sw)(self, caches, fetch);
    for (const event of ['install', 'activate']) {
      const waitUntil = vi.fn();
      listeners.get(event)!({ waitUntil });
      await waitUntil.mock.calls[0][0];
    }
    expect(matchAll).toHaveBeenCalledWith({ type: 'window', includeUncontrolled: true });
    expect(put).toHaveBeenCalledWith(expect.stringMatching(/:shell$/), path);
    for (const file of ['/appearance.js', '/pwa-route-guard.js', '/pwa-register.js']) {
      expect(put).toHaveBeenCalledWith(expect.stringMatching(/:static$/), file);
    }
    expect(fetch.mock.calls.map(([key]) => key).filter(key => key.includes('app') && !key.endsWith('.js'))).toEqual([path]);
    expect(caches.delete).toHaveBeenCalledExactlyOnceWith('obelisk-v1:static');
    expect(skipWaiting).toHaveBeenCalledOnce();
    expect(claim).toHaveBeenCalledOnce();
    expect(postMessage).not.toHaveBeenCalled();
  });

  it('keeps the Spanish app for an offline restart after visiting the home page or hitting quota', async () => {
    const store = new Map<string, Response>();
    let reply: string | null = 'app';
    let full = false;
    const cache = {
      keys: async () => [...store.keys()].map(key => ({ url: `https://obelisk.test${key}` })),
      put: async (key: string, value: Response) => { if (full) throw new Error('quota'); store.set(key, value); },
      match: async (key: string) => store.get(key)?.clone(),
    };
    const fetch = async () => { if (!reply) throw new Error('offline'); return new Response(reply); };
    const visit = new Function('self', 'caches', 'fetch', `${sw}; return handleNavigation;`)(
      { addEventListener: () => {} }, { open: async () => cache, match: cache.match }, fetch,
    );
    const navigate = async (path: string) => (await visit({}, new URL(path, 'https://obelisk.test'))).text();
    expect(await navigate('/es/app')).toBe('app');
    reply = 'landing';
    expect(await navigate('/es')).toBe('landing');
    full = true;
    reply = 'refreshed';
    expect(await navigate('/es/app')).toBe('refreshed');
    reply = null;
    expect(await navigate('/es/app?tab=feed')).toBe('app');
    expect(await navigate('/es')).toBe('app');
    const launch = await visit({}, new URL('https://obelisk.test/app?tab=feed'));
    expect(launch.status).toBe(302);
    expect(launch.headers.get('Location')).toBe('https://obelisk.test/es/app?tab=feed');
    store.set('/pt/app', new Response('português'));
    const next = await visit({}, new URL('https://obelisk.test/app'));
    expect(next.headers.get('Location')).toBe('https://obelisk.test/pt/app');
    expect(await navigate('/pt/app')).toBe('português');
    expect(await navigate('/es/app')).toBe('app');
    store.set('/app', new Response('english'));
    expect(await navigate('/app')).toBe('english');
  });

  it('keeps one offline shell per language and never caches a redirect', async () => {
    // Evaluate the worker's pure helpers in isolation.
    const helpers = new Function(
      'self',
      `${sw.slice(0, sw.indexOf('async function putIfCacheable'))}; return { isAppShellNavigation, shellKeyFor, isCacheableResponse };`,
    )({ location: { origin: 'https://obelisk.test' }, addEventListener: () => {} });
    const u = (p: string) => new URL(p, 'https://obelisk.test');
    for (const p of ['/', '/app', '/app/x', '/es', '/es/app', '/pt/app?c=1']) {
      expect(helpers.isAppShellNavigation(u(p)), p).toBe(true);
    }
    for (const p of ['/guides', '/es/guides', '/esx/app', '/p/x']) {
      expect(helpers.isAppShellNavigation(u(p)), p).toBe(false);
    }
    expect(helpers.shellKeyFor(u('/app'))).toBe('/app');
    expect(helpers.shellKeyFor(u('/es/app'))).toBe('/es/app');
    expect(helpers.shellKeyFor(u('/pt'))).toBe('/pt/app');
    expect(helpers.isCacheableResponse({ ok: true, redirected: true, type: 'basic' })).toBe(false);
    expect(helpers.isCacheableResponse({ ok: true, redirected: false, type: 'basic' })).toBe(true);
  });
});
