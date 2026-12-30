/** DM discovery and delivery. See docs/features/dm-metadata-privacy.md for the routing boundary. */
import { CodedError } from '@/utils/errors/codes';
import type { Event as NostrEvent } from 'nostr-tools';
import { parseInboxRelayList, parseRelayList } from '@nostr-wot/data';
import type { NostrSigner as DmNostrSigner } from '@nostr-wot/signers';
import { KIND_DM_INBOX_RELAYS, KIND_RELAY_LIST } from '@/constants/nostr/nip-kinds';
import type { BridgeContext } from '../facade/context';
import { newestEvent } from '../profile/profile-sync-cache';
import { PROFILE_RELAYS } from '@/constants/nostr-bridge/profile';
import type { PublishSignedOpts } from '../publish/publish';
import { isImportableRelayUrl, uniqueRelayUrls } from '../relay/relay-list';
import { RelayListCache } from './relay-cache';
import { ensureInboxPublished } from './inbox-list';

export type DmRelaysContext = Pick<BridgeContext, 'session' | 'relays' | 'queryRelaysWithConfidence'>;

export interface DmRelaysDeps {
  /** The session's signer for DM-side events (`session/signer`), or null when logged out. */
  dmSigner(): DmNostrSigner | null;
  publishSignedEvent(ev: NostrEvent, relays: string[], opts: PublishSignedOpts): Promise<NostrEvent>;
}

export class DmRelaysModule {
  /**
   * Our own NIP-17 inbox and NIP-65 relays beyond the active one, resolved
   * after the DM subscription opens so other clients' deliveries are heard.
   * Also where our self-copy of a gift wrap goes.
   */
  private myRelays: string[] = [];
  // NIP-65 read relays are for explicit NIP-04 sends and account data.
  private readonly recipientReadRelays = new RelayListCache();
  // Cache usable inboxes to avoid a visible discovery read on every DM.
  private readonly partnerInboxRelays = new RelayListCache();

  constructor(
    private readonly ctx: DmRelaysContext,
    private readonly deps: DmRelaysDeps,
  ) {}

  mine(): readonly string[] {
    return this.myRelays;
  }

  setMine(relays: string[]): void {
    this.myRelays = relays;
  }

  /** Logout: the next session resolves its own lists. The per-peer caches are public data and stay. */
  reset(): void {
    this.myRelays = [];
  }

  /**
   * Look up NIP-65 (kind 10002) read relays for NIP-04 and account data.
   * These relays do not authorize NIP-17 delivery.
   */
  async fetchRecipientReadRelays(pubkey: string): Promise<string[]> {
    const cached = this.recipientReadRelays.get(pubkey);
    if (cached) return Array.from(cached);
    const searchRelays = Array.from(new Set([...this.ctx.relays(), ...PROFILE_RELAYS]));
    const result = await this.ctx.queryRelaysWithConfidence(
      searchRelays,
      { kinds: [KIND_RELAY_LIST], authors: [pubkey], limit: 1 },
      4000,
    );
    const event = newestEvent(result.events);
    const read = event ? parseRelayList(event, 'public').read.filter(isImportableRelayUrl) : [];
    if (event || result.complete) this.recipientReadRelays.set(pubkey, read);
    return read;
  }

  /** Wide reads are for discovery only. Only the recipient's latest kind 10050 names delivery targets. */
  async fetchPartnerInboxRelays(pubkey: string): Promise<string[]> {
    const cached = this.partnerInboxRelays.get(pubkey);
    if (cached) return Array.from(cached);
    try {
      const searchRelays = Array.from(new Set([...this.ctx.relays(), ...this.myRelays, ...PROFILE_RELAYS]));
      const { events } = await this.ctx.queryRelaysWithConfidence(
        searchRelays,
        { kinds: [KIND_DM_INBOX_RELAYS], authors: [pubkey], limit: 1 },
        4000,
        // Retry must see newly published inboxes even after an empty result.
        { cache: 'bypass' },
      );
      const newest = newestEvent(events.filter(ev => ev.pubkey === pubkey && ev.kind === KIND_DM_INBOX_RELAYS));
      const relays = newest ? uniqueRelayUrls(parseInboxRelayList(newest, 'public')) : [];
      if (relays.length) this.partnerInboxRelays.set(pubkey, relays);
      return relays;
    } catch {
      return [];
    }
  }

  /** NIP-17 forbids guessing where to send a wrap. An empty target list could also select default relays. */
  async resolveGiftWrapRelays(pubkey: string): Promise<{ relays: string[] }> {
    const relays = await this.fetchPartnerInboxRelays(pubkey);
    if (!relays.length) throw new CodedError('dm-inbox-unavailable', 'No usable NIP-17 inbox found');
    return { relays };
  }

  /**
   * Fetch the user's own kind 10050 (NIP-17 inbox) + kind 10002 (NIP-65)
   * relay lists across a wide search net. Used after connect to extend the
   * incoming-DM subscription onto the relays where other clients (Damus,
   * Amethyst, Primal, …) actually deliver DMs addressed to us.
   */
  // NIP-17 inbox relay list (kind 10050). `@nostr-wot/dm/cache` also exports
  // `KIND_DM_INBOX_RELAYS` plus `fetchInboxRelays`/`publishInboxRelays`,
  // but that submodule pulls in `@nostr-wot/data`'s separate pool/coalescer
  // (used by the WoT/profile hooks elsewhere in the app). The bridge already
  // has its own well-exercised relay-list fetch/publish path
  // (`queryRelaysWithConfidence` + `signAndPublish`/`publishSignedEvent`, the
  // same one `fetchRecipientReadRelays` uses), so DM inbox-list I/O stays on
  // that instead of standing up a second pool for it.
  async fetchMine(): Promise<string[]> {
    const session = this.ctx.session();
    if (!session) return [];
    const me = session.pubKeyHex;
    const searchRelays = Array.from(new Set([...this.ctx.relays(), ...PROFILE_RELAYS]));
    const out = new Set<string>();
    try {
      const { events } = await this.ctx.queryRelaysWithConfidence(
        searchRelays,
        { kinds: [KIND_RELAY_LIST, KIND_DM_INBOX_RELAYS], authors: [me] },
        4000,
      );
      // Pick the newest of each kind.
      const newest = new Map<number, NostrEvent>();
      for (const ev of events) {
        const cur = newest.get(ev.kind);
        if (!cur || ev.created_at > cur.created_at) newest.set(ev.kind, ev);
      }
      const meta = newest.get(10002);
      if (meta) {
        const { read, write } = parseRelayList(meta, 'public');
        read.forEach((u) => { if (isImportableRelayUrl(u)) out.add(u); });
        write.forEach((u) => { if (isImportableRelayUrl(u)) out.add(u); });
      }
      const inbox = newest.get(10050);
      if (inbox) parseInboxRelayList(inbox, 'public').forEach((u) => { if (isImportableRelayUrl(u)) out.add(u); });
    } catch {
      // best-effort, fall through to whatever we have
    }
    return Array.from(out);
  }

  /** Publish our kind-10050 inbox list when it is missing or stale (`./inbox-list.ts`). */
  ensureInboxPublished(): Promise<void> {
    return ensureInboxPublished(this.ctx, { ...this.deps, mine: () => this.myRelays });
  }
}
