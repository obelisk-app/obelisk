import { describe, expect, it, vi } from 'vitest';
import { parseCommunityLink } from '@/schemas/relay/community-link';

describe('parseCommunityLink', () => {
  it('never reassigns an invitation to the other environment when the relay is omitted', async () => {
    const prod = 'https://obelisk.ar/es/invite/DemoInvite1234567890';
    const dev = 'https://test.obelisk.ar/es/invite/DemoInvite1234567890';
    expect(parseCommunityLink(dev)).toBeNull();
    expect(parseCommunityLink(prod.replace('https:', 'http:'))).toBeNull();
    expect(parseCommunityLink(prod)).toMatchObject({ relay: 'wss://public.obelisk.ar' });
    vi.stubEnv('NEXT_PUBLIC_OBELISK_STAGING', '1');
    vi.resetModules();
    try {
      const { parseCommunityLink: parseDev } = await import('@/schemas/relay/community-link');
      expect(parseDev(prod)).toBeNull();
      expect(parseDev(dev)).toMatchObject({ relay: 'wss://test-relay.obelisk.ar' });
    } finally { vi.unstubAllEnvs(); vi.resetModules(); }
  });
  it('accepts a community address and a relay invitation', () => {
    expect(parseCommunityLink('chat.example')).toEqual({ kind: 'relay', url: 'wss://chat.example' });
    expect(parseCommunityLink('wss://chat.example/groups')).toEqual({ kind: 'relay', url: 'wss://chat.example/groups' });
    expect(parseCommunityLink('https://obelisk.example/es/invite/code-abc?relay=chat.example'))
      .toEqual({ kind: 'relay-invite', code: 'code-abc', relay: 'wss://chat.example' });
  });

  it('does not treat invalid invitations or arbitrary website URLs as community addresses', () => {
    for (const query of ['?relay=', '?relay=a.example&relay=b.example', '?relay=a.example%26relay=b.example', '?relay=a.example%2Fmore', '?relay=test-relay.obelisk.ar']) {
      expect(parseCommunityLink(`https://obelisk.ar/es/invite/DemoInvite1234567890${query}`)).toBeNull();
    }
    expect(parseCommunityLink('https://obelisk.example/invite/naddr1invalid#secret')).toBeNull();
    expect(parseCommunityLink('https://obelisk.example/invite/naddr1invalid')).toBeNull();
    expect(parseCommunityLink('naddr1invalid')).toBeNull();
    expect(parseCommunityLink('https://obelisk.example/marketing')).toBeNull();
    expect(parseCommunityLink('file:///etc/hostname')).toBeNull();
    expect(parseCommunityLink('wss://user:password@chat.example')).toBeNull();
    expect(parseCommunityLink('chat.example#secret')).toBeNull();
  });
});
