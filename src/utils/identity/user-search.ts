import type { Event as NostrEvent } from 'nostr-tools/pure';
import { NIP05_RE, NIP50_RELAYS, SEARCH_RESULTS_PER_RELAY, type UserHit } from '@/constants/identity/user-search';
import { KIND_METADATA } from '@/constants/nostr/nip-kinds';
import { safeJsonParse } from '@/utils/storage/json-safe';

function text(value: unknown): string | null {
  return typeof value === 'string' ? value.trim() || null : null;
}

function folded(text: string) {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

/** Some indexes ignore `search` and return their latest profiles. Check both
 * name fields, even when the server matched a username hidden by display_name. */
export function matchesPerson(term: string, fields: (string | null | undefined)[]) {
  const haystack = folded(fields.join(' '));
  return folded(term).split(/\s+/).every(part => haystack.includes(part));
}

function profileHit(event: NostrEvent, term: string, resolvedPubkey?: string): UserHit | null {
  const value = safeJsonParse<unknown>(event.content, null);
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const data = value as Record<string, unknown>;
  const name = text(data.name);
  const display = text(data.display_name) ?? text(data.displayName);
  const address = text(data.nip05);
  const nip05 = address && NIP05_RE.test(address) ? address : null;
  if (event.pubkey !== resolvedPubkey && !matchesPerson(term, [display, name, nip05])) return null;
  return {
    pubkey: event.pubkey,
    ...(event.sig && Array.isArray(event.tags) ? { profileEvent: event } : {}),
    displayName: display ?? name,
    picture: text(data.picture) ?? text(data.image),
    nip05,
  };
}

/** Keep the exact NIP-05 match available to fill in its picture and name. */
export function userSearchHits(events: readonly NostrEvent[], term: string, resolvedPubkey?: string): UserHit[] {
  const latest = new Map<string, NostrEvent>();
  for (const event of events) {
    if (event.kind !== KIND_METADATA || !/^[a-f0-9]{64}$/.test(event.pubkey)
      || event.tags?.some(tag => tag[0] === 'h')) continue;
    const previous = latest.get(event.pubkey);
    if (!previous || event.created_at > previous.created_at || (event.created_at === previous.created_at && event.id < previous.id)) latest.set(event.pubkey, event);
  }
  return [...latest.values()].map(event => profileHit(event, term, resolvedPubkey))
    .filter((row): row is UserHit => !!row).slice(0, SEARCH_RESULTS_PER_RELAY * NIP50_RELAYS.length);
}
