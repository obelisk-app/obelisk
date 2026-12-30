// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GET } from '@/app/.well-known/assetlinks.json/route';
import { unstable_doesMiddlewareMatch } from 'next/experimental/testing/server';
import { config } from '@/proxy';

const key = 'OBELISK_COMMUNITIES_RELEASE_SHA256';
const synthetic = Array(32).fill('b7').join(':');
const get = (host = 'obelisk.ar') => GET(new Request(`https://${host}/.well-known/assetlinks.json`, {
  headers: { host, 'accept-language': 'es', cookie: 'locale=pt' },
}));

afterEach(() => vi.unstubAllEnvs());

describe('Android domain association', () => {
  it('skips the locale proxy even in a Spanish browser', () => {
    const matches = (url: string) => unstable_doesMiddlewareMatch({ config, url, headers: { 'accept-language': 'es' } });
    expect(matches('/.well-known/assetlinks.json')).toBe(false);
    expect(matches('/invite/DemoInvite1234567890')).toBe(true);
  });
  it.each([undefined, '', 'debug', synthetic.slice(3), `${synthetic},${synthetic}`])('leaves the host unassociated without one valid fingerprint (%#)', async (value) => {
    vi.stubEnv(key, value);
    expect(await get().json()).toEqual([]);
  });

  it('keeps Dev and other deployments separate', async () => {
    vi.stubEnv(key, synthetic);
    expect(await get('test.obelisk.ar').json()).toEqual([]);
    expect(await get('obelisk.ar.invalid').json()).toEqual([]);
    vi.stubEnv('NEXT_PUBLIC_OBELISK_STAGING', '1');
    expect(await get().json()).toEqual([]);
  });

  it('returns JSON without redirection or cookies for the approved release signer', async () => {
    vi.stubEnv(key, synthetic);
    vi.stubEnv('NEXT_PUBLIC_OBELISK_STAGING', '0');
    const res = get();
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('application/json');
    expect(res.headers.has('location')).toBe(false);
    expect(res.headers.has('set-cookie')).toBe(false);
    expect(await res.json()).toEqual([{
      relation: ['delegate_permission/common.handle_all_urls'],
      target: { namespace: 'android_app', package_name: 'ar.obelisk.communities', sha256_cert_fingerprints: [synthetic.toUpperCase()] },
    }]);
  });
});
