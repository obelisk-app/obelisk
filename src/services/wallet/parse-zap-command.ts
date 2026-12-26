// Parse a `/zap` slash command into a ZapTarget. Frontend-only: resolves
// recipients from the bridge's user-metadata cache and the current channel's
// member list, so any channel user (and any pubkey on the relay) can be
// zapped by name or npub.

import { formatPubkey, npubToHex } from '@nostr-wot/data';
import { getBridgeImpl } from '@/services/nostr-bridge';
import type { ZapTarget } from '@/store/chat/message-zap';

export interface ParsedMessage {
  id: string;
  pubkey: string;
}

/**
 * Why a `/zap` was refused, as a code the composer words for the reader:
 * `invalid` (not a /zap at all), `ambiguous` (a name that fits more than one
 * member, carried in `token`), `unknown-user` (nothing in `token` resolves),
 * `no-target` (nobody to zap), `self`.
 */
export type ZapCommandError = 'invalid' | 'ambiguous' | 'unknown-user' | 'no-target' | 'self';

export type ParseResult =
  | { ok: true; target: ZapTarget }
  | { ok: false; error: ZapCommandError; token?: string };

/**
 * Accepted forms (all frontend-only):
 *   /zap                       → reply target, else last message from someone else
 *   /zap 100                   → same with default amount
 *   /zap <npub|nprofile|hex>   → that user's most recent message in channel
 *   /zap <…> 100               → with amount
 *   /zap @name                 → match channel member by display/profile name
 */
export function parseZapCommand(
  content: string,
  groupId: string,
  messages: ReadonlyArray<ParsedMessage>,
  myPubkey: string | null,
  replyingTo: ParsedMessage | null,
): ParseResult {
  const m = /^\/zap(?:\s+(.+))?$/i.exec(content.trim());
  if (!m) return { ok: false, error: 'invalid' };
  const args = (m[1] ?? '').trim().split(/\s+/).filter(Boolean);

  const bridge = getBridgeImpl();
  const metadata = bridge?.userMetadata.get() ?? {};
  const memberList = bridge?.membersByGroup.get()[groupId] ?? [];

  let amount: number | undefined;
  let comment = '';
  const isKey = (s: string) => /^@?(?:nostr:)?(?:npub1|nprofile1|[0-9a-f]{64}$)/i.test(s);
  const isAmount = (s: string) => !isKey(s) && /^(?:[-+]?\d|\.\d|Infinity$|NaN$)/.test(s);
  let amountIndex = args.findIndex(isAmount);
  const first = amountIndex < 0 ? args.length : amountIndex;
  const prefix = args.slice(0, first);
  const keyIndex = prefix.findIndex(isKey);
  if (keyIndex >= 0) {
    // A picked identity cannot be overridden by a member named after the
    // command. Allow legacy mention text only *before* the key.
    if (keyIndex !== prefix.length - 1) return { ok: false, error: 'invalid' };
  } else if (first > 0 && amountIndex >= 0) {
    // A display name may itself contain a number (Agent 47). If two name
    // boundaries fit, asking for an npub is safer than changing the amount
    // or letting a member named "Alice 21 thanks" intercept Alice's zap.
    const input = args.join(' ').replace(/^@/, '').toLowerCase();
    const matches = new Set<number>();
    for (const pk of memberList) {
      for (const label of [metadata[pk]?.name, metadata[pk]?.displayName]) {
        if (!label) continue;
        const name = label.toLowerCase();
        if (input === name) matches.add(-1);
        else if (input.startsWith(`${name} `)) {
          const end = name.split(' ').length;
          if (isAmount(args[end])) matches.add(end);
        }
      }
    }
    if (matches.size > 1) return { ok: false, error: 'ambiguous', token: prefix.join(' ') };
    if (matches.size === 1) amountIndex = [...matches][0];
  }
  const hasExplicitRecipient = amountIndex > 0;
  if (amountIndex >= 0) {
    if (!/^\d+$/.test(args[amountIndex])) return { ok: false, error: 'invalid' };
    amount = Number(args[amountIndex]);
    if (!Number.isSafeInteger(amount) || amount <= 0 || amount > Number.MAX_SAFE_INTEGER / 1000) {
      return { ok: false, error: 'invalid' };
    }
    comment = args.slice(amountIndex + 1).join(' ');
    if (!hasExplicitRecipient && comment) return { ok: false, error: 'invalid' };
    args.splice(amountIndex);
  }
  const userToken = args.join(' ');
  let recipientPubkey: string | null = null;

  if (userToken) {
    const resolved = resolveRecipient(keyIndex < 0 ? userToken : prefix[keyIndex], memberList, metadata);
    if (resolved === 'ambiguous') {
      return { ok: false, error: 'ambiguous', token: userToken };
    }
    if (!resolved) return { ok: false, error: 'unknown-user', token: userToken };
    recipientPubkey = resolved;
  } else if (replyingTo) {
    recipientPubkey = replyingTo.pubkey;
  } else {
    const last = [...messages].reverse().find((x) => x.pubkey !== myPubkey);
    recipientPubkey = last?.pubkey ?? null;
    if (!recipientPubkey) return { ok: false, error: 'no-target' };
  }

  if (recipientPubkey === myPubkey) {
    return { ok: false, error: 'self' };
  }

  // Find the message id to tag (`e`): explicit reply, else recipient's most
  // recent message in this channel. May be undefined → user-zap (no `e` tag).
  let messageId: string | undefined;
  if (replyingTo && replyingTo.pubkey === recipientPubkey) {
    messageId = replyingTo.id;
  } else {
    const last = [...messages].reverse().find((x) => x.pubkey === recipientPubkey);
    messageId = last?.id;
  }

  const meta = metadata[recipientPubkey];
  const displayName = meta?.displayName || meta?.name || formatPubkey(recipientPubkey);

  return {
    ok: true,
    target: {
      messageId,
      recipientPubkey,
      recipientLud16: meta?.lud16 ?? null,
      displayName,
      groupId,
      defaultAmountSats: amount,
      defaultComment: comment,
    },
  };
}

/**
 * Who `token` means. A pubkey when it is unambiguous; `'ambiguous'` when a
 * display name fits more than one member, because a name is not an identity:
 * anyone can set theirs to match somebody else's, and silently paying the
 * first one the roster happened to list is how money reaches an impostor.
 */
function resolveRecipient(
  token: string,
  memberPubkeys: ReadonlyArray<string>,
  metadata: Record<string, { name?: string | null; displayName?: string | null }>,
): string | 'ambiguous' | null {
  const trimmed = token.trim();
  if (!trimmed) return null;

  const stripped = trimmed.replace(/^@/, '').replace(/^nostr:/i, '');
  if (/^(?:npub1|nprofile1)/i.test(stripped)) return npubToHex(stripped) || null;
  if (/^[0-9a-f]{64}$/i.test(stripped)) return stripped.toLowerCase();

  // Second pass: treat the whole input as a display-name query. Display
  // names can contain spaces, so we match against the joined input (sans a
  // leading `@`).
  const needle = trimmed.replace(/^@/, '').toLowerCase();
  if (!needle) return null;
  const namesOf = (pk: string): string[] => {
    const meta = metadata[pk];
    return [meta?.displayName, meta?.name].filter((n): n is string => typeof n === 'string' && n.length > 0);
  };
  const unique = (pks: string[]): string | 'ambiguous' | null => {
    const distinct = [...new Set(pks)];
    if (distinct.length === 0) return null;
    return distinct.length === 1 ? distinct[0] : 'ambiguous';
  };
  const exact = unique(
    memberPubkeys.filter((pk) => namesOf(pk).some((n) => n.toLowerCase() === needle)),
  );
  if (exact) return exact;
  // Looser: substring match, held to the same standard.
  return unique(
    memberPubkeys.filter((pk) => namesOf(pk).some((n) => n.toLowerCase().includes(needle))),
  );
}

