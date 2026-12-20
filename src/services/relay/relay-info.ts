/**
 * NIP-11 relay information document fetcher.
 *
 * Each relay exposes metadata at the same URL with the wss/ws scheme
 * swapped for https/http and Accept: application/nostr+json. We cache
 * results in localStorage to avoid re-hitting every page load.
 */

import { registerRuntimeCache } from '@/services/local-data/runtime-caches';
import { DEFAULT_RELAYS } from '@/constants/nostr-bridge/relay';
import { normalizeRelayUrl } from '@/utils/relay-url/normalize';
import { parseRelayUrl } from '@nostr-wot/relay';
import { nip19 } from 'nostr-tools';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';

export type RelayInfo = {
  name?: string;
  description?: string;
  icon?: string;
  /** NIP-11 service signing key. Resolve the operator separately via contact. */
  pubkey?: string;
  contact?: string;
  /** Presence, even when empty, advertises channel moderation v1. */
  publicEditors?: string[];
  signedLayouts?: boolean;
  /** NIP-11 `supported_nips`. Search needs it to tell a relay that honours
   *  the NIP-50 `search` field from one that silently ignores it and hands
   *  back unfiltered recent events. */
  supportedNips?: ReadonlyArray<number>;
  /** When the entry was fetched (ms epoch). Used for TTL. */
  fetchedAt: number;
};

/** NIP-50 (`search` filter field). */
const NIP_SEARCH = 50;

/**
 * Whether a relay advertises NIP-50. `null` info (fetch failed, or not yet
 * fetched) is treated as *supported*: assuming otherwise would make every
 * search fall back to client-side-only matching on a cold cache, which is
 * far worse than occasionally trusting a relay that turns out not to
 * filter. Callers that need certainty should await `fetchRelayInfo` first.
 */
export function supportsSearch(info: RelayInfo | null): boolean {
  if (!info || !info.supportedNips) return true;
  return info.supportedNips.includes(NIP_SEARCH);
}

export function suggestedRelaysFromEnv(value?: string): ReadonlyArray<{ url: string }> {
  const urls = (value ?? '').split(',').map(url => url.trim()).filter(url => parseRelayUrl(url, { policy: 'public-wss' }));
  return [...new Set(urls.map(normalizeRelayUrl))].map(url => ({ url }));
}

// Keep the directory visible on deployments without a custom list. Staging
// has its own defaults; browsing must never import production communities.
const recommended = suggestedRelaysFromEnv(process.env.NEXT_PUBLIC_RECOMMENDED_RELAYS);
export const SUGGESTED_RELAYS = recommended.length ? recommended : DEFAULT_RELAYS.map((url) => ({ url }));

import { createLocalStore } from '@/services/common/local-store';

const TTL_MS = 24 * 60 * 60 * 1000; // 24h
const FETCH_TIMEOUT_MS = 5000;

type Cache = Record<string, RelayInfo>;

const cacheStore = createLocalStore<Cache>('obelisk:relay-info-v3', {});

function toHttpUrl(wsUrl: string): string {
  return wsUrl.replace(/^ws:/, 'http:').replace(/^wss:/, 'https:');
}

/** Best-effort favicon URL for a relay's host. */
export function faviconFor(wsUrl: string): string | null {
  try {
    const u = new URL(wsUrl);
    return `${u.protocol === 'ws:' ? 'http:' : 'https:'}//${u.host}/favicon.ico`;
  } catch {
    return null;
  }
}

const inflight = new Map<string, {
  promise: Promise<RelayInfo | null>;
  controller: AbortController;
  timer: ReturnType<typeof setTimeout>;
}>();
let generation = 0;

registerRuntimeCache({
  id: 'relay-info-requests', category: 'channels', scope: 'public', sensitive: false,
  inspect: () => ({ pending: inflight.size }),
  invalidate: () => {
    generation++;
    for (const { controller, timer } of inflight.values()) {
      clearTimeout(timer);
      controller.abort();
    }
    inflight.clear();
  },
});

export function operatorPubkeyFromRelayInfo(info: RelayInfo | null): string | null {
  if (info?.contact?.startsWith('npub1')) {
    try {
      const decoded = nip19.decode(info.contact);
      if (decoded.type === 'npub' && typeof decoded.data === 'string') return decoded.data;
    } catch {
      // Fall through to the relay service pubkey.
    }
  }
  return info?.pubkey ?? null;
}

export function isPublicEditor(info: RelayInfo | null, pubkey: string): boolean {
  if (!info?.pubkey || !info.publicEditors || !pubkey) return false;
  const fingerprint = sha256(new TextEncoder().encode(`${info.pubkey}:${pubkey}`));
  return info.publicEditors.includes(bytesToHex(fingerprint));
}

export async function fetchRelayInfo(wsUrl: string, maxAge = TTL_MS): Promise<RelayInfo | null> {
  const cache = cacheStore.load();
  const cached = cache[wsUrl];
  if (cached && Date.now() - cached.fetchedAt < maxAge) return cached;

  const existing = inflight.get(wsUrl);
  if (existing) return existing.promise;

  const owner = generation;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  // Schedule after registering so synchronous fetch failures cannot leave a stale request behind.
  const promise = Promise.resolve().then(async () => {
    try {
      if (owner !== generation) return null;
      const res = await fetch(toHttpUrl(wsUrl), {
        headers: { Accept: 'application/nostr+json' },
        signal: controller.signal,
      });
      if (owner !== generation || controller.signal.aborted || !res.ok) return null;
      const json = (await res.json()) as { name?: string; description?: string; icon?: string; pubkey?: string; contact?: string; supported_nips?: unknown; channel_moderation?: { version?: number; public_editors?: unknown; signed_layouts?: boolean } };
      const moderation = json.channel_moderation;
      if (owner !== generation || controller.signal.aborted) return null;
      const info: RelayInfo = {
        name: typeof json.name === 'string' ? json.name : undefined,
        description: typeof json.description === 'string' ? json.description : undefined,
        icon: typeof json.icon === 'string' ? json.icon : undefined,
        pubkey: typeof json.pubkey === 'string' && /^[0-9a-f]{64}$/i.test(json.pubkey) ? json.pubkey.toLowerCase() : undefined,
        contact: typeof json.contact === 'string' ? json.contact : undefined,
        publicEditors: moderation?.version === 1 && Array.isArray(moderation.public_editors)
          ? moderation.public_editors.filter((v): v is string => typeof v === 'string' && /^[0-9a-f]{64}$/.test(v)) : undefined,
        signedLayouts: moderation?.version === 1 && moderation.signed_layouts === true,
        // Some relays list NIPs as strings ("50") or as extension names
        // ("nip50"); keep only the plain numbers rather than guessing.
        supportedNips: Array.isArray(json.supported_nips)
          ? json.supported_nips.filter((n): n is number => typeof n === 'number')
          : undefined,
        fetchedAt: Date.now(),
      };
      cacheStore.save({ ...cacheStore.load(), [wsUrl]: info });
      return info;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
      if (inflight.get(wsUrl)?.controller === controller) inflight.delete(wsUrl);
    }
  });

  inflight.set(wsUrl, { promise, controller, timer });
  return promise;
}
