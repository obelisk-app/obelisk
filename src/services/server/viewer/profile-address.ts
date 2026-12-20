import 'server-only';
import { cache } from 'react';
import { get } from 'node:https';
import { nip19 } from 'nostr-tools';
import { NIP05_RE } from '@/constants/identity/user-search';
import { NIP05_FETCH_TIMEOUT_MS } from '@/constants/identity/nip05-verify';
import { MAX_BYTES, UA } from '@/constants/server/link-preview';
import { publicHostAddresses } from '@/services/server/link-preview/safe-fetch';
import { parseIdentifier } from '@/services/social/identifier';

/** Only the requested name, over HTTPS. Pin the checked DNS answer to the
 * socket, keep the domain for TLS, and never follow a redirect (NIP-05). */
async function lookupName(name: string, domain: string, timeoutMs: number): Promise<string | null> {
  const signal = AbortSignal.timeout(timeoutMs);
  const body = await new Promise<string>((resolve, reject) => {
    const req = get({
      hostname: domain, path: `/.well-known/nostr.json?name=${encodeURIComponent(name)}`,
      headers: { accept: 'application/json', 'user-agent': UA },
      agent: false, signal,
      lookup(host, options, callback) {
        publicHostAddresses(host).then(records => {
          if (options.all) return callback(null, records);
          const record = records.find(r => r.family === 4) ?? records[0];
          callback(null, record.address, record.family);
        }, error => callback(error, '', 0));
      },
    }, response => {
      if (response.statusCode !== 200) {
        response.destroy();
        return reject(new Error('Identity lookup failed'));
      }
      const chunks: Buffer[] = [];
      let length = 0;
      response.on('error', reject);
      response.on('data', (chunk: Buffer) => {
        length += chunk.length;
        if (length > MAX_BYTES) response.destroy(new Error('Identity response too large'));
        else chunks.push(chunk);
      });
      response.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    });
    req.on('error', reject);
  });
  const pubkey: unknown = JSON.parse(body)?.names?.[name];
  return typeof pubkey === 'string' && /^[a-f0-9]{64}$/i.test(pubkey) ? pubkey.toLowerCase() : null;
}

/** Request-scoped: metadata and the page must see the same name binding.
 * Use a key-based preview URL so a reassignment cannot reuse the old card. */
export const resolveProfileAddress = cache(async (id: string, timeoutMs = NIP05_FETCH_TIMEOUT_MS) => {
  let value: string;
  try { value = decodeURIComponent(id).trim().replace(/^nostr:/i, ''); } catch { return null; }
  if (value.includes('@')) {
    const match = NIP05_RE.exec(value.toLowerCase());
    if (!match) return null;
    const [, name, domain] = match;
    if (name.length > 255 || domain.length > 253 || domain.split('.').some(label =>
      !label || label.length > 63 || label.startsWith('-') || label.endsWith('-'))) return null;
    const pubkey = await lookupName(name, domain, timeoutMs).catch(() => null);
    return { address: `${name}@${domain}`, pubkey, card: pubkey ? nip19.npubEncode(pubkey) : null };
  }
  const target = parseIdentifier(id);
  // Bare hex in /notes names an event; in /p it is always a person.
  const pubkey = /^[0-9a-f]{64}$/i.test(value) ? value.toLowerCase() : target?.kind === 'profile' ? target.pubkey : null;
  if (!pubkey || !/^[a-f0-9]{64}$/.test(pubkey)) return null;
  return { address: null, pubkey, card: nip19.npubEncode(pubkey) };
});
