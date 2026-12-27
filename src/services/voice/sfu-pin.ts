/**
 * Per-channel SFU pin (NIP-78 kind 30078).
 *
 * Lets channel admins bind a `voice-sfu` channel to a specific SFU operator
 * (pubkey, URL, and trusted-author relays) without baking those values
 * into the dex's build. Anyone can run their own SFU; the channel just
 * names which one to use.
 *
 *   d-tag:    `obelisk-sfu:<channelId>`
 *   content:  JSON `{ pubkey, url, trustedRelays }` (all hex / wss strings)
 *   author:   the channel admin who set the pin (latest-wins per author,
 *             across-author resolution is admin-set membership)
 *
 * Resolution order in `pickSfu`:
 *   1. channel pin (kind 30078 d=obelisk-sfu:<channelId>) - this module
 *   2. kind 31313 advertisement                           - sfu-control.ts
 *   3. NEXT_PUBLIC_SFU_* env vars                         - sfu-control.ts
 *
 * The env vars are now only a *suggested default* in the channel-settings
 * UI, not a global pin.
 */
import type { Event as NostrEvent, Filter } from 'nostr-tools';

import { getBridge, getBridgeImpl, isImportableRelayUrl } from '@/services/nostr-bridge';
import { KIND_NIP78_APP_DATA as KIND_NIP78 } from '@/constants/nostr/nip-kinds';
import { VoiceError } from '@/utils/voice/errors';
import { registerClientResetHook } from '@/services/common/reset';

export interface SfuPin {
  pubkey: string;
  url: string;
  trustedRelays: readonly string[];
  /** General signaling relays, used only by the legacy RPC fallback. */
  relays: readonly string[];
  /** Author who published the pin (NIP-29 admin pubkey). */
  setBy: string;
  /** `created_at` of the underlying event, used for newest-wins. */
  createdAt: number;
}

export interface SfuEndpointInfo {
  pubkey: string;
  url: string;
  relays: readonly string[];
  trustedRelays: readonly string[];
  cap: number | null;
  operator: string | null;
  region: string | null;
}

const cache = new Map<string, SfuPin>();
const subscribed = new Map<string, () => void>();
let stopRelayWatch: (() => void) | undefined;
let epoch = 0;

function resetPins() {
  epoch++;
  stopRelayWatch?.();
  stopRelayWatch = undefined;
  for (const stop of subscribed.values()) stop();
  subscribed.clear();
  cache.clear();
}
registerClientResetHook(resetPins);

export function dTagFor(channelId: string): string {
  return `obelisk-sfu:${channelId}`;
}

/**
 * Resolve and validate the public descriptor for an SFU URL. Channel admins
 * only enter the URL; the signed pin stores the verified identity and relay
 * fallback advertised by that server.
 */
export async function fetchSfuInfo(rawUrl: string): Promise<SfuEndpointInfo> {
  let base: URL;
  try {
    base = new URL(rawUrl.trim());
  } catch {
    throw new VoiceError('sfuUrlInvalid', 'SFU URL must be a valid http(s) URL');
  }
  if (base.protocol !== 'https:' && base.protocol !== 'http:') {
    throw new VoiceError('sfuUrlInvalid', 'SFU URL must be http(s)://');
  }
  const url = base.origin;
  const response = await fetch(new URL('/info', url), {
    headers: { accept: 'application/json' },
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new VoiceError('sfuInfoHttp', `SFU /info returned HTTP ${response.status}`);
  const info = await response.json() as Record<string, unknown>;
  if (info.service !== 'obelisk-sfu') throw new VoiceError('sfuNotObelisk', 'URL is not an Obelisk SFU');
  if (typeof info.pubkey !== 'string' || !/^[0-9a-f]{64}$/i.test(info.pubkey)) {
    throw new VoiceError('sfuInfoInvalid', 'SFU /info returned an invalid pubkey');
  }
  if (typeof info.url === 'string') {
    let advertised: URL;
    try {
      advertised = new URL(info.url);
    } catch {
      throw new VoiceError('sfuInfoInvalid', 'SFU /info returned an invalid URL');
    }
    if (advertised.origin !== url) {
      throw new VoiceError('sfuOriginMismatch', 'SFU /info URL does not match the configured origin');
    }
  }
  const relays = Array.isArray(info.relays)
    ? info.relays.filter((r): r is string => typeof r === 'string' && isImportableRelayUrl(r))
    : [];
  const trustedRelays = Array.isArray(info.trustedAuthorRelays)
    ? info.trustedAuthorRelays.filter(
        (r): r is string => typeof r === 'string' && isImportableRelayUrl(r),
      )
    : [];
  return {
    pubkey: info.pubkey.toLowerCase(),
    url,
    relays,
    trustedRelays,
    cap: typeof info.cap === 'number' && Number.isFinite(info.cap) ? info.cap : null,
    operator: typeof info.operator === 'string' && /^[0-9a-f]{64}$/i.test(info.operator)
      ? info.operator.toLowerCase()
      : null,
    region: typeof info.region === 'string' ? info.region : null,
  };
}

function ingest(channelId: string, ev: NostrEvent): void {
  try {
    const parsed = JSON.parse(ev.content) as Partial<SfuPin>;
    if (typeof parsed.pubkey !== 'string' || !/^[0-9a-f]{64}$/i.test(parsed.pubkey)) return;
    if (typeof parsed.url !== 'string' || !parsed.url.startsWith('http')) return;
    // Strict filter: pins authored on a dev box can carry
    // wss://localhost:* / RFC-1918 entries that hang every browser
    // visiting the channel: SfuRpc subscribes to the listed relays for
    // its kind 25050 responses, and a never-resolving WebSocket to a
    // private host stalls `getRouterRtpCapabilities` until the rpc
    // timeout fires (the symptom we tracked back from
    // "[voice] SfuClient.start failed Error: rpc timeout: getRouterRtpCapabilities"
    // with `wss://localhost:4869` in the browser console). Dropping
    // them at ingestion is cheaper than filtering everywhere downstream.
    const trustedRelays = Array.isArray(parsed.trustedRelays)
      ? parsed.trustedRelays.filter(
          (r): r is string =>
            typeof r === 'string' && isImportableRelayUrl(r),
        )
      : [];
    const relays = Array.isArray(parsed.relays)
      ? parsed.relays.filter(
          (r): r is string => typeof r === 'string' && isImportableRelayUrl(r),
        )
      : trustedRelays;
    const pin: SfuPin = {
      pubkey: parsed.pubkey.toLowerCase(),
      url: parsed.url,
      trustedRelays,
      relays,
      setBy: ev.pubkey,
      createdAt: ev.created_at,
    };
    const existing = cache.get(channelId);
    // Newest-wins. Two admins both setting a pin race on `created_at`; the
    // later edit beats the earlier one. Same idiom we use everywhere else.
    if (existing && existing.createdAt >= ev.created_at) return;
    cache.set(channelId, pin);
  } catch (err) {
    // The next valid pin wins, but a pin that does not parse is the one
    // reason an admin's "set SFU" visibly did nothing, so name the event.
    console.warn('[voice] ignoring unparseable SFU pin', ev.id, 'from', ev.pubkey.slice(0, 8), err);
  }
}

/**
 * Open (idempotent) a long-lived subscription for the given channel's SFU
 * pin. Safe to call repeatedly; only the first call per channel actually
 * subscribes.
 */
export async function ensureSfuPinSub(channelId: string): Promise<void> {
  if (subscribed.has(channelId)) return;
  const generation = epoch;
  const origin = getBridgeImpl()?.currentRelayUrl?.get();
  await getBridge();
  const impl = getBridgeImpl();
  if (!impl || epoch !== generation || subscribed.has(channelId) || impl.currentRelayUrl?.get() !== origin) return;
  stopRelayWatch ??= impl.currentRelayUrl?.subscribe(url => { if (url !== origin) resetPins(); });
  const filter: Filter = { kinds: [KIND_NIP78], '#d': [dTagFor(channelId)] };
  subscribed.set(channelId, impl.subscribeFilter(filter, (ev) => {
    if (epoch === generation) ingest(channelId, ev);
  }));
}

export function getSfuPin(channelId: string): SfuPin | null {
  return cache.get(channelId) ?? null;
}

/**
 * Wait for `pickSfu` callers: open the sub if needed, give the relay a
 * brief window to deliver the latest event, and return the cached pin.
 * `null` means no pin has been set for this channel.
 */
export async function resolveSfuPin(channelId: string, coldWaitMs = 1500): Promise<SfuPin | null> {
  const generation = epoch;
  await ensureSfuPinSub(channelId);
  if (epoch !== generation) return null;
  const cached = cache.get(channelId);
  if (cached) return cached;
  // Cold-cache wait. Replaceable kinds are returned immediately by compliant
  // relays, so a short delay is enough, and keeping it short means a
  // missing pin doesn't block the join.
  await new Promise((r) => setTimeout(r, coldWaitMs));
  return epoch === generation ? cache.get(channelId) ?? null : null;
}

/**
 * Publish a kind 30078 SFU pin for the channel. Any channel admin can
 * publish; the dex enforces this client-side by hiding the editor when
 * the user isn't an admin. The relay enforces NIP-29 admin membership.
 */
export async function publishSfuPin(
  channelId: string,
  pin: {
    pubkey: string;
    url: string;
    trustedRelays: readonly string[];
    relays?: readonly string[];
  },
): Promise<void> {
  await getBridge();
  const impl = getBridgeImpl();
  if (!impl) throw new Error('bridge not ready');
  const content = JSON.stringify({
    pubkey: pin.pubkey.toLowerCase(),
    url: pin.url,
    trustedRelays: [...pin.trustedRelays],
    relays: [...(pin.relays ?? pin.trustedRelays)],
  });
  await impl.publishEvent({
    kind: KIND_NIP78,
    content,
    tags: [
      ['d', dTagFor(channelId)],
      ['e', channelId],
      ['t', 'obelisk-sfu-pin'],
    ],
  });
}

/** Test-only reset. */
export const __testing = {
  reset: resetPins,
  ingest,
};
