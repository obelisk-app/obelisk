/**
 * What every voice transport call shares: the publish
 * options that pin a call to its relay and survive NIP-42 `restricted:`,
 * and the voice-priority subscription that outlives quota CLOSEs.
 */
import { resubscribeOnQuotaClose, type BridgeImpl } from '@/services/nostr-bridge';
import { verifyEvent, type Event } from 'nostr-tools';
import { KIND_VOICE_PRESENCE, KIND_VOICE_SIGNAL } from '@/constants/nostr/nip-kinds';
import { pushVoiceDebug } from './debug';
import type { VoiceClientOptions } from './client-options';

const VOICE_SUB_WATCHDOG_MS = 2500;

export interface VoiceTransportOptions {
  fixedMembers?: ReadonlySet<string>;
  tableGrant?: VoiceClientOptions['tableGrant'];
  owner?: string;
  browserHost?: string;
  findHosts?: boolean;
  /**
   * When set, all mesh voice traffic is pinned to this relay instead of the
   * bridge's currently-viewed relay. This keeps an active call's beacons and
   * signaling alive while the user browses other servers.
   */
  relayUrl?: string | null;
  /**
   * A relay closed the roster or signal subscription for quota / rate-limit
   * reasons (`true`) and it is backing off before reopening, or it is being
   * served again (`false`). Lets the UI say "reconnecting" instead of
   * showing a call that silently stopped hearing its peers.
   */
  onSubscriptionDegraded?: (which: 'roster' | 'signals', degraded: boolean) => void;
}

export type VoiceBridge = BridgeImpl;

// `authRetryOnRestricted`: a whitelist relay refuses an EVENT sent before
// NIP-42 AUTH completes with `restricted:`, which nostr-tools never retries.
// Every beacon and signal from a fresh or reconnected socket was lost to it.
function publishOpts(options?: VoiceTransportOptions) {
  return options?.relayUrl
    ? { extraRelays: [options.relayUrl], mode: 'replace' as const, authRetryOnRestricted: true }
    : { authRetryOnRestricted: true };
}

export async function publishViaBridge(
  b: VoiceBridge,
  template: { kind: number; content: string; tags: string[][] },
  options?: VoiceTransportOptions,
  extra?: { signStartDeadlineMs?: number },
  leaving = false,
): Promise<void> {
  // The bridge may have switched accounts while a signal waited for it.
  const owner = options?.owner;
  const session = owner ? b.captureSessionGuard?.() : undefined;
  const assertCurrent = () => {
    session?.();
    const grant = options?.tableGrant;
    if (grant && (grant.visit.aborted || (!leaving && grant.active.aborted) || b.currentRelayUrl.get() !== options.relayUrl)) {
      throw new DOMException('Table call ended', 'AbortError');
    }
    if (owner && b.getPublicKey() !== owner) throw new DOMException('Voice session ended', 'AbortError');
  };
  assertCurrent();
  if (options?.fixedMembers && template.kind === KIND_VOICE_SIGNAL &&
      !options.fixedMembers.has(template.tags.find(([tag]) => tag === 'p')?.[1] ?? '')) {
    throw new DOMException('Outside the call', 'AbortError');
  }
  if (options?.browserHost) template.tags.push(['browser-host', options.browserHost]);
  await b.publishEvent(template, { ...publishOpts(options), ...extra, ...(owner ? { assertCurrent } : {}) });
}

/** Filter before any roster state, diagnostic exceptions or deferred signals. */
export function fixedVoiceEvent(ev: Event, which: 'roster' | 'signals', members: ReadonlySet<string>, now: number): boolean {
  if (!members.has(ev.pubkey) || ev.created_at > now + 15 || ev.tags.length > 48 || ev.content.length > 65536) return false;
  const presence = which === 'roster';
  if (ev.kind !== (presence ? KIND_VOICE_PRESENCE : KIND_VOICE_SIGNAL) || ev.created_at < now - (presence ? 150 : 45)) return false;
  const types = ev.tags.filter(([key]) => key === 't');
  if (types.length !== 1 || types[0][1] !== (presence ? 'obelisk-voice-presence' : 'obelisk-voice-signal')) return false;
  if (ev.tags.some(([key, value]) => key === 'sfu' || key === 'test-peer' || key === 'browser-host' || key === 'v' || value === 'obelisk-mesh-test-peer')) return false;
  if (presence) {
    if (ev.content !== '') return false;
    const expiry = ev.tags.filter(([key]) => key === 'expiration');
    const until = Number(expiry[0]?.[1]);
    if (expiry.length !== 1 || !Number.isSafeInteger(until) || until <= now || until > ev.created_at + 151) return false;
  }
  try { return verifyEvent(ev); } catch { return false; }
}

function subscribeOpts(options?: VoiceTransportOptions) {
  return {
    watchdogMs: VOICE_SUB_WATCHDOG_MS,
    ...(options?.relayUrl
      ? {
          relays: [options.relayUrl],
          relayMode: 'replace' as const,
          affectsRelayAccess: false,
        }
      : {}),
  };
}

/**
 * Open a voice subscription that survives quota / rate-limit CLOSEs. The
 * bridge's watchdog already reissues on silence and on auth CLOSEs, but a
 * rate-limit CLOSE is final there, and a call cannot work without its
 * roster and signal feed.
 */
export function subscribeVoice(
  b: VoiceBridge,
  which: 'roster' | 'signals',
  filter: Parameters<typeof b.subscribeFilterWatched>[0],
  onEvent: Parameters<typeof b.subscribeFilterWatched>[1],
  options: VoiceTransportOptions,
): () => void {
  const current = () => (!options.owner || b.getPublicKey() === options.owner) && (!options.tableGrant ||
    !options.tableGrant.visit.aborted && !options.tableGrant.active.aborted && b.currentRelayUrl.get() === options.relayUrl);
  if (!current()) throw new Error('Voice session ended');
  return resubscribeOnQuotaClose(
    ({ onQuotaOrRateLimitClose, alive }) => !current() ? () => {} : b.subscribeVoiceFilterWatched(
      filter,
      (ev) => {
        if (!current()) return;
        if (options.fixedMembers && !fixedVoiceEvent(ev, which, options.fixedMembers, Math.floor(Date.now() / 1000))) return;
        const hosts = ev.tags.filter(([name]) => name === 'browser-host');
        const expected = options.findHosts ? ev.pubkey : options.browserHost;
        if (expected ? hosts.length !== 1 || hosts[0][1] !== expected : hosts.length !== 0) return;
        alive();
        onEvent(ev);
      },
      { ...subscribeOpts(options), onQuotaOrRateLimitClose, onEose: () => alive('eose'), answerAuth: true },
    ),
    {
      onDegraded: (degraded) => {
        if (degraded) console.warn('[voice]', which, 'subscription rate-limited; reopening with backoff');
        pushVoiceDebug({ kind: 'relay-error', payload: { subscription: which, rateLimited: degraded } });
        options.onSubscriptionDegraded?.(which, degraded);
      },
    },
  );
}
