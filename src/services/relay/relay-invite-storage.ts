/**
 * Where a relay invite waits between visits (`obelisk-dex/relay-invite`).
 * Bridge-free on purpose: the `/invite/<code>` landing only keeps the code,
 * and must not download the relay client to do it. Redeeming is
 * `./relay-invite.ts`.
 */
import { RELAY_INVITE_KEY } from '@/constants/relay/relay-invite';
import { inviteNeedsRedeem, type StoredRelayInvite } from '@/utils/relay/relay-invite';

export function readStoredInvite(): StoredRelayInvite | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(RELAY_INVITE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredRelayInvite>;
    if (typeof parsed.code !== 'string' || typeof parsed.relay !== 'string') return null;
    const redeemed = Array.isArray(parsed.redeemed) ? parsed.redeemed.filter((p) => typeof p === 'string') : [];
    const steer = parsed.steer === 'offered' || parsed.steer === 'declined' ? parsed.steer : undefined;
    return { code: parsed.code, relay: parsed.relay, redeemed, ...(steer ? { steer } : {}), ...(parsed.review === true ? { review: true } : {}) };
  } catch {
    return null;
  }
}

function writeStoredInvite(invite: StoredRelayInvite | null): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (invite) window.localStorage.setItem(RELAY_INVITE_KEY, JSON.stringify(invite));
    else window.localStorage.removeItem(RELAY_INVITE_KEY);
    return true;
  } catch {
    return false;
  }
}

/**
 * Keep the code from a link. A new code replaces any older one; keys it
 * already let in stay recorded. Opening a link is asking to go to its relay
 * again, so whether that was offered before is forgotten.
 */
export function storeInvite(code: string, relay: string, review = false): boolean {
  const prev = readStoredInvite();
  const same = prev && prev.code === code && prev.relay === relay ? prev : null;
  const needsReview = review || same?.review;
  if (!writeStoredInvite({ code, relay, redeemed: same?.redeemed ?? [], ...(needsReview ? { review: true } : {}) })) return false;
  const saved = readStoredInvite();
  return saved?.code === code && saved.relay === relay && (!needsReview || saved.review === true);
}

/** The app took (or tried to take) the person to the invite's relay, or they said no: not again for this code. */
export function markInviteSteered(code: string, steer: 'offered' | 'declined'): void {
  const invite = readStoredInvite();
  if (!invite || invite.code !== code) return;
  writeStoredInvite({ ...invite, steer });
}

export function forgetInvite(): void {
  writeStoredInvite(null);
}

export function markRedeemed(pubkey: string): void {
  const invite = readStoredInvite();
  if (!invite || invite.redeemed.includes(pubkey)) return;
  writeStoredInvite({ ...invite, redeemed: [...invite.redeemed, pubkey] });
}

/** Whether the stored invite still has to be redeemed for `pubkey` on `relay`. */
export function pendingInviteFor(relay: string | null, pubkey: string | null): StoredRelayInvite | null {
  const invite = readStoredInvite();
  return inviteNeedsRedeem(invite, relay, pubkey) ? invite : null;
}

/** A fresh invite can wait for the person to choose or create their first account. */
export function hasInviteWaitingForKey(relay: string | null): boolean {
  const invite = readStoredInvite();
  return !!invite && invite.redeemed.length === 0 && inviteNeedsRedeem(invite, relay, 'any');
}
