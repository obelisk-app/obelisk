import { describe, expect, it } from 'vitest';
import { signerAppHref } from '@/utils/nip46/signer-link';

describe('signerAppHref', () => {
  const pairing = 'ab'.repeat(32) + '?relay=wss%3A%2F%2Frelay.nsec.app&relay=wss%3A%2F%2Fnos.lol&secret=a%2Bb%23c&name=Obelisk&perms=sign_event%3A1';
  const uri = 'nostrconnect://' + pairing;

  it('keeps the complete QR payload and lets Android resolve the signer', () => {
    expect(signerAppHref(uri, 'Mozilla/5.0 (Linux; Android 15)')).toBe(
      'intent://' + pairing + '#Intent;scheme=nostrconnect;end',
    );
  });

  it('uses the original link on other platforms', () => {
    expect(signerAppHref(uri, 'Mozilla/5.0 (iPhone)')).toBe(uri);
  });

  it('refuses foreign schemes and injected Android intent fields', () => {
    expect(signerAppHref(uri + '#Intent;package=other;end', 'Android')).toBe('');
    expect(signerAppHref('https://example.com', 'Android')).toBe('');
  });
});
