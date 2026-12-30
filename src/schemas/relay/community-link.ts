import { cleanInviteCode, inviteLinkRelay, mismatchedInviteOrigin } from '@/utils/relay/relay-invite';
import { normalizeRelayInput } from '@/utils/relay-url/relay-url-input';

type CommunityLink =
  | { kind: 'relay-invite'; code: string; relay: string }
  | { kind: 'relay'; url: string };

/** The rendered page and its public preview must agree about the issuer. */
export function parseInviteQuery(query: { relay?: string | string[] }): string | null {
  return Object.keys(query).every(key => key === 'relay') ? inviteLinkRelay(query.relay) : null;
}

/** Check invitation links before allowing an address to reach the relay input parser. */
export function parseCommunityLink(raw: string): CommunityLink | null {
  const value = raw.trim();
  if (!value || /^naddr1[a-z0-9]+$/i.test(value)) return null;
  if (/^https?:\/\//i.test(value)) {
    try {
      const url = new URL(value);
      if (url.username || url.password || mismatchedInviteOrigin(url)) return null;
      const match = /^\/(?:en\/|es\/|pt\/)?invite\/([^/]+)\/?$/.exec(url.pathname);
      if (!match) return null;
      const code = cleanInviteCode(match[1]);
      if (!code || value.includes('#') || value.endsWith('?')) return null;
      if (url.search && (!url.search.startsWith('?relay=') || url.search.includes('&'))) return null;
      const relay = inviteLinkRelay(url.searchParams.get('relay') ?? undefined);
      return relay ? { kind: 'relay-invite', code, relay } : null;
    } catch {
      return null;
    }
  }
  if (/^(?!wss?:\/\/)[a-z][\w+.-]*:\/\//i.test(value) || value.includes('#')) return null;
  const url = normalizeRelayInput(value);
  if (!url) return null;
  const parsed = new URL(url);
  if (parsed.username || parsed.password) return null;
  return { kind: 'relay', url };
}
