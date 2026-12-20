// @vitest-environment node
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import type { LookupFunction } from 'node:net';
import { nip19 } from 'nostr-tools';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { resolveProfileAddress } from '@/services/server/viewer/profile-address';

const mocks = vi.hoisted(() => ({ get: vi.fn(), lookup: vi.fn() }));
vi.mock('node:https', () => ({ get: mocks.get }));
vi.mock('node:dns/promises', () => ({ default: { lookup: mocks.lookup } }));
const key = 'ab'.repeat(32);

function respond(body: string, statusCode = 200) {
  mocks.get.mockImplementation((options: { hostname: string; lookup: LookupFunction }, send) => {
    const request = new EventEmitter();
    options.lookup(options.hostname, { all: true }, (error, addresses) => {
      if (error) return request.emit('error', error);
      expect(addresses).toEqual([{ family: 4, address: '93.184.216.34' }]);
      const response = Object.assign(new PassThrough(), { statusCode });
      send(response);
      response.end(body);
    });
    return request;
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.lookup.mockResolvedValue([{ family: 4, address: '93.184.216.34' }]);
  respond(JSON.stringify({ names: { alice: key.toUpperCase(), other: 'f'.repeat(64) } }));
});

describe('public profile addresses', () => {
  it('resolves a URL-encoded name without treating the domain as a file extension', async () => {
    expect(await resolveProfileAddress('Alice%40Example.org')).toEqual({
      address: 'alice@example.org', pubkey: key, card: nip19.npubEncode(key),
    });
    expect(mocks.get).toHaveBeenCalledWith(expect.objectContaining({
      hostname: 'example.org', path: '/.well-known/nostr.json?name=alice',
    }), expect.any(Function));
  });

  it('rejects bad hosts, ports and non-profile Nostr links before lookup', async () => {
    for (const input of ['a@localhost', 'a@x..org', 'a@x.org:443', 'alice@x.org%2Fpath', nip19.noteEncode(key)]) {
      expect(await resolveProfileAddress(input)).toBeNull();
    }
    expect(mocks.get).not.toHaveBeenCalled();
  });

  it('does not follow redirects, accept a different name or use a malformed response', async () => {
    for (const [body, status] of [['{"names":{"alice":"bad"}}', 200], ['not json', 200],
      [JSON.stringify({ names: { bob: key } }), 200], [JSON.stringify({ names: { alice: key } }), 302],
      [JSON.stringify({ names: { alice: key }, extra: 'x'.repeat(530000) }), 200]] as const) {
      respond(body, status);
      expect((await resolveProfileAddress('alice@example.org'))?.pubkey).toBeNull();
    }
    expect(mocks.get).toHaveBeenCalledTimes(5);
  });

  it('rejects a domain if one of the socket addresses is private', async () => {
    mocks.lookup.mockResolvedValueOnce([{ family: 4, address: '93.184.216.34' }, { family: 4, address: '10.0.0.1' }]);
    expect((await resolveProfileAddress('alice@example.org'))?.pubkey).toBeNull();
  });
});
