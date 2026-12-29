import { finalizeEvent, getPublicKey, verifyEvent } from 'nostr-tools/pure';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { registerBridge, unregisterBridge } from '@/services/nostr-bridge/facade/bridge-slot';
import { fakeBridge } from '@tests/support/fake-bridge';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import { BlossomUploadError, uploadEncryptedBlob, uploadToBlossom } from '@/services/media/blossom';
import { BLOSSOM_IMAGE_SERVERS, BLOSSOM_IMAGE_TIMEOUT_MS, BLOSSOM_SERVERS, ENCRYPTED_BLOSSOM_SERVERS } from '@/constants/media/blossom';

const signEventTemplate = vi.fn();
beforeEach(() => {
  signEventTemplate.mockReset();
  registerBridge(fakeBridge({}, { signEventTemplate }));
});
afterEach(() => unregisterBridge());

function descriptor(bytes: Uint8Array, type = 'application/octet-stream', origin = 'https://cdn.example') {
  const hash = bytesToHex(sha256(bytes));
  return { url: `${origin}/${hash}`, sha256: hash, size: bytes.byteLength, type, uploaded: 1_700_000_000 };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}

describe('uploadToBlossom', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });
  const png = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRuoAAAAASUVORK5CYII='), c => c.charCodeAt(0));
  const image = { type: 'image/png', arrayBuffer: async () => png.slice().buffer } as File;
  const key = new Uint8Array(32).fill(5);
  const denied = { ok: false, status: 401, text: async () => 'Pubkey not authorized by any storage rule' };

  it('uses the active signer for each host, stopping on a bridge replacement even with the same npub', async () => {
    const myPubkey = getPublicKey(key);
    const first = fakeBridge({ myPubkey }, { signEventTemplate });
    signEventTemplate.mockImplementation(async template => finalizeEvent(template, key));
    registerBridge(first);
    const fetch = vi.fn().mockResolvedValueOnce(denied).mockImplementationOnce(async () => {
      registerBridge(fakeBridge({ myPubkey }, { signEventTemplate }));
      return denied;
    });
    vi.stubGlobal('fetch', fetch);
    await expect(uploadToBlossom(image)).rejects.toMatchObject({ name: 'AbortError' });
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(signEventTemplate).toHaveBeenCalledTimes(2);
    expect(signEventTemplate.mock.calls.map(([event]) => event.tags.at(-1))).toEqual([
      ['server', 'blossom.band'], ['server', 'blossom.primal.net'],
    ]);
  });

  it('never sends bytes under a different signing key or without an active session', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    signEventTemplate.mockImplementation(async template => finalizeEvent(template, key));
    await expect(uploadToBlossom(image)).rejects.toMatchObject({ name: 'AbortError' });
    unregisterBridge();
    await expect(uploadToBlossom(image)).rejects.toMatchObject({ code: 'not-logged-in' });
    expect(fetch).not.toHaveBeenCalled();
    expect(signEventTemplate).toHaveBeenCalledOnce();
  });

  it('signs pre-login uploads with the generated secret key', async () => {
    const secretKey = new Uint8Array(32).fill(1);
    const uploaded = descriptor(new Uint8Array([1, 2, 3]), 'image/png', BLOSSOM_IMAGE_SERVERS[0]);
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => uploaded });
    vi.stubGlobal('fetch', fetchMock);
    const file = {
      type: 'image/png',
      arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer,
    } as File;

    await expect(uploadToBlossom(file, secretKey)).resolves.toBe(uploaded.url);
    expect(fetchMock).toHaveBeenCalledOnce();
    const authorization = fetchMock.mock.calls[0][1].headers.Authorization as string;
    const event = JSON.parse(atob(authorization.slice('Nostr '.length)));
    expect(event.kind).toBe(24242);
    expect(event.pubkey).toBe(getPublicKey(secretKey));
    expect(signEventTemplate).not.toHaveBeenCalled();
  });

  it('tries only servers a browser can upload to, blossom.band first', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: false, status: 500, text: async () => '' });
    vi.stubGlobal('fetch', fetchMock);
    const file = { type: 'image/png', arrayBuffer: async () => new Uint8Array([4]).buffer } as File;
    await expect(uploadToBlossom(file, new Uint8Array(32).fill(4))).rejects.toThrow();
    const hosts = fetchMock.mock.calls.map((c) => new URL(c[0]).origin);
    expect(hosts).toEqual(BLOSSOM_IMAGE_SERVERS);
    expect(hosts[0]).toBe('https://blossom.band');
    // No CORS on its upload preflight: every browser upload to it fails.
    expect(hosts).not.toContain('https://nostr.build');
  });

  it.each([1, 2])('uses the verified URL for a new key after %i signed storage denials', async (count) => {
    const uploaded = descriptor(png, image.type, BLOSSOM_IMAGE_SERVERS[count]);
    const fetch = vi.fn();
    for (let i = 0; i < count; i++) fetch.mockResolvedValueOnce(denied);
    fetch.mockResolvedValueOnce({ ok: true, json: async () => uploaded });
    vi.stubGlobal('fetch', fetch);
    await expect(uploadToBlossom(image, key)).resolves.toBe(uploaded.url);
    expect(fetch).toHaveBeenCalledTimes(count + 1);
    for (const [index, [url, init]] of fetch.mock.calls.entries()) {
      const server = BLOSSOM_IMAGE_SERVERS[index];
      expect(url).toBe(`${server}/upload`);
      expect(init).toMatchObject({ method: 'PUT', redirect: 'error', body: png });
      const event = JSON.parse(atob(init.headers.Authorization.slice(6).replaceAll('-', '+').replaceAll('_', '/')));
      expect(verifyEvent(event)).toBe(true);
      expect(event.pubkey).toBe(getPublicKey(key));
      expect(event.tags).toEqual([['t', 'upload'], ['x', uploaded.sha256], ['expiration', String(event.created_at + 300)], ['server', new URL(server).hostname]]);
    }
  });

  it('times out a stalled network request only after the signer approves', async () => {
    vi.useFakeTimers();
    const approved = deferred<void>();
    const signer = vi.fn(async (template: Parameters<typeof finalizeEvent>[0]) => {
      await approved.promise;
      return finalizeEvent(template, key);
    });
    const uploaded = descriptor(png, image.type, BLOSSOM_IMAGE_SERVERS[1]);
    const fetch = vi.fn().mockImplementationOnce((_url, { signal }: RequestInit) => new Promise((_, reject) => {
      signal!.addEventListener('abort', () => reject(signal!.reason));
    })).mockResolvedValueOnce({ ok: true, json: async () => uploaded });
    vi.stubGlobal('fetch', fetch);
    const pending = uploadToBlossom(image, undefined, { signEventTemplate: signer });
    await vi.advanceTimersByTimeAsync(BLOSSOM_IMAGE_TIMEOUT_MS + 50);
    expect(fetch).not.toHaveBeenCalled();
    expect(signer).toHaveBeenCalledOnce();
    approved.resolve();
    await vi.advanceTimersByTimeAsync(BLOSSOM_IMAGE_TIMEOUT_MS + 1);
    await expect(pending).resolves.toBe(uploaded.url);
    expect(signer).toHaveBeenCalledTimes(2);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('stops the sequence if the next signature is declined', async () => {
    const fetch = vi.fn().mockResolvedValue(denied);
    vi.stubGlobal('fetch', fetch);
    const signer = vi.fn().mockImplementationOnce(async (template) => finalizeEvent(template, key)).mockRejectedValueOnce(new Error('Declined'));
    await expect(uploadToBlossom(image, undefined, { signEventTemplate: signer })).rejects.toThrow('Declined');
    expect(signer).toHaveBeenCalledTimes(2);
    expect(fetch).toHaveBeenCalledOnce();
  });

  it('stops immediately when account creation is dismissed during a request', async () => {
    const controller = new AbortController();
    const fetch = vi.fn().mockImplementation(async () => { controller.abort(); return denied; });
    vi.stubGlobal('fetch', fetch);
    await expect(uploadToBlossom(image, key, { signal: controller.signal })).rejects.toMatchObject({ name: 'AbortError' });
    expect(fetch).toHaveBeenCalledOnce();
  });

  it('skips descriptors with an unexpected origin, type, size or hash', async () => {
    const first = descriptor(png, image.type, BLOSSOM_IMAGE_SERVERS[0]);
    const second = descriptor(png, image.type, BLOSSOM_IMAGE_SERVERS[1]);
    for (const bad of [{ url: first.url.replace('https:', 'http:') }, { url: second.url }, { type: 'text/html' }, { size: 999 }, { sha256: 'a'.repeat(64) }]) {
      const fetch = vi.fn().mockResolvedValueOnce({ ok: true, json: async () => ({ ...first, ...bad }) })
        .mockResolvedValueOnce({ ok: true, json: async () => second });
      vi.stubGlobal('fetch', fetch);
      await expect(uploadToBlossom(image, key)).resolves.toBe(second.url);
      expect(fetch).toHaveBeenCalledTimes(2);
    }
  });

  it('preserves the smaller public host list for other files', async () => {
    const fetch = vi.fn().mockResolvedValue(denied);
    vi.stubGlobal('fetch', fetch);
    await expect(uploadToBlossom({ ...image, type: 'video/webm' }, key)).rejects.toThrow(BlossomUploadError);
    expect(fetch.mock.calls.map(([url]) => new URL(url).origin)).toEqual(BLOSSOM_SERVERS);
  });

  it('cancels after signing rather than sending an upload for a replaced account', async () => {
    const signed = deferred<void>();
    const secretKey = new Uint8Array(32).fill(3);
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    let active = true;
    const signer = vi.fn(async (template: Parameters<typeof finalizeEvent>[0]) => {
      await signed.promise;
      return finalizeEvent(template, secretKey);
    });
    const pending = uploadToBlossom({ type: 'image/png', arrayBuffer: async () => new Uint8Array([1]).buffer } as File, undefined, {
      signEventTemplate: signer,
      assertCurrent: () => { if (!active) throw new DOMException('Account replaced', 'AbortError'); },
    });
    const result = pending.catch((error: Error) => error);
    await vi.waitFor(() => expect(signer).toHaveBeenCalledOnce());
    active = false;
    signed.resolve();
    expect(await result).toMatchObject({ name: 'AbortError' });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(signer).toHaveBeenCalledOnce();
  });

  it.each([true, false])('cancels after a fetch resolves (ok=%s), without returning its URL or trying another server', async (ok) => {
    const response = deferred<Response>();
    const fetchMock = vi.fn(() => response.promise);
    vi.stubGlobal('fetch', fetchMock);
    let active = true;
    const pending = uploadToBlossom({ type: 'image/png', arrayBuffer: async () => new Uint8Array([1]).buffer } as File, new Uint8Array(32).fill(4), {
      assertCurrent: () => { if (!active) throw new DOMException('Account replaced', 'AbortError'); },
    });
    const result = pending.catch((error: Error) => error);
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    active = false;
    response.resolve({ ok, status: ok ? 200 : 503, text: async () => 'Unavailable', json: async () => descriptor(new Uint8Array([1]), 'image/png') } as Response);
    expect(await result).toMatchObject({ name: 'AbortError' });
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it('when every server refuses, says so as one BlossomUploadError with a reason per server', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 413, text: async () => 'too big' }));
    const file = { type: 'image/png', arrayBuffer: async () => new Uint8Array([1]).buffer } as File;
    const err = await uploadToBlossom(file, new Uint8Array(32).fill(2)).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(BlossomUploadError);
    expect((err as BlossomUploadError).reasons).toHaveLength(BLOSSOM_IMAGE_SERVERS.length);
    expect((err as BlossomUploadError).reasons[0]).toContain('413 too big');
    warn.mockRestore();
  });
});

describe('uploadEncryptedBlob', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('signs with a throwaway key, never the session, and hides the mime type', async () => {
    signEventTemplate.mockClear();
    const blob = new Uint8Array([9, 9, 9]);
    const hash = bytesToHex(sha256(blob));
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: false, status: 401, text: async () => 'unknown key' })
      .mockResolvedValueOnce({ ok: true, json: async () => descriptor(blob) });
    vi.stubGlobal('fetch', fetchMock);

    await expect(uploadEncryptedBlob(blob)).resolves.toBe(`https://cdn.example/${hash}`);
    expect(signEventTemplate).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const events = fetchMock.mock.calls.map((c) => {
      const auth = c[1].headers.Authorization as string;
      return JSON.parse(atob(auth.slice('Nostr '.length)));
    });
    // Same throwaway key across the fallback, but each token is bound to its server.
    expect(events[0].pubkey).toBe(events[1].pubkey);
    const servers = events.map((e) => e.tags.find((t: string[]) => t[0] === 'server')?.[1]);
    expect(servers[0]).not.toBe(servers[1]);
    expect(servers[0]).toBe(new URL(fetchMock.mock.calls[0][0]).host);
    for (const call of fetchMock.mock.calls) {
      expect(call[1].headers['Content-Type']).toBe('application/octet-stream');
    }
  });

  it('uses a different throwaway key per upload', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => descriptor(new Uint8Array([1])) });
    vi.stubGlobal('fetch', fetchMock);
    await uploadEncryptedBlob(new Uint8Array([1]));
    await uploadEncryptedBlob(new Uint8Array([1]));
    const pubkeys = fetchMock.mock.calls.map((c) =>
      JSON.parse(atob((c[1].headers.Authorization as string).slice(6))).pubkey);
    expect(pubkeys[0]).not.toBe(pubkeys[1]);
  });

  it('goes to the servers that accept opaque blobs, not the media-sniffing ones', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: false, status: 500, text: async () => '' });
    vi.stubGlobal('fetch', fetchMock);
    await expect(uploadEncryptedBlob(new Uint8Array([1]))).rejects.toThrow();
    const hosts = fetchMock.mock.calls.map((c) => new URL(c[0]).origin);
    expect(hosts).toEqual(ENCRYPTED_BLOSSOM_SERVERS);
    expect(hosts).not.toContain('https://blossom.primal.net');
  });

  it("treats an HTML 200 or a URL that doesn't name the blob as a failure, and says why", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => { throw new SyntaxError('Unexpected token <'); } })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ ...descriptor(new Uint8Array([2])), url: 'https://cdn.example/something-else' }) });
    vi.stubGlobal('fetch', fetchMock);
    await expect(uploadEncryptedBlob(new Uint8Array([2]))).rejects.toThrow(/not a Blossom JSON response.*does not name the uploaded blob/);
  });
});
