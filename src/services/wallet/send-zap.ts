import { mayHavePaid } from '@nostr-wot/wallet/nwc';
import { captureActiveSession } from '@/services/session/connection';
import { requestZapInvoice } from './lnurl-zap';
import { normalizeRelayUrl } from '@/utils/relay-url/normalize';
import { getBridgeImpl, isImportableRelayUrl } from '@/services/nostr-bridge';
import { KIND_REACTION } from '@/constants/nostr/nip-kinds';
import type { NipSigner } from '@/types/nostr/nip-signer';
import { codeOrMessage, errorCodeOf } from '@/utils/errors/codes';
import { connectWallet, isWalletAvailable } from './wallet';
import { MARKER_NO_BRIDGE } from '@/constants/wallet/zap';
import type { ZapRecipient } from '@/types/wallet/zap';
import { watchPostZap } from './post-zap';

/**
 * Sending a zap from a channel: pay through the user's wallet (`./wallet`, the
 * same path invoice cards pay through: a connected NWC wallet, else WebLN),
 * then post a ⚡ reaction carrying the invoice so everyone in the channel
 * sees it.
 *
 * Why not `zapViaWebLN` from @nostr-wot/wallet: it returns only the preimage,
 * and the in-channel marker needs the invoice and the signed zap request. If
 * the SDK returned those too, this could call it instead.
 */

/** Why a zap cannot start, in the order the checks run. The UI translates these. */
export type ZapErrorCode = 'noAddress' | 'addressChanged' | 'noWallet' | 'invalidAmount' | 'noSigner' | 'pending' | 'unconfirmed' | 'self' | 'serverChanged' | 'postChanged';

export class ZapError extends Error {
  constructor(readonly code: ZapErrorCode) {
    super(code);
    this.name = 'ZapError';
  }
}

export type { ZapRecipient } from '@/types/wallet/zap';

export type ZapSigner = Pick<NipSigner, 'pubkey' | 'signEvent'>;

export interface ZapDraft {
  recipient: ZapRecipient;
  amountSats: number;
  comment: string;
  lud16: string | null;
  signer: ZapSigner | null;
  currentRelay: string | null;
}

/** Local checks passed; the recipient address is revalidated before invoice creation. */
export interface ReadyZap extends ZapDraft {
  lud16: string;
  signer: ZapSigner;
}

export type ZapCheck = { ok: true; zap: ReadyZap } | { ok: false; reason: ZapErrorCode };

/** The first reason this zap cannot start, before anything leaves the browser. */
export function checkZap(draft: ZapDraft): ZapCheck {
  if (draft.signer?.pubkey === draft.recipient.recipientPubkey) return { ok: false, reason: 'self' };
  if (!isWalletAvailable(draft.signer?.pubkey ?? null)) return { ok: false, reason: 'noWallet' };
  if (!Number.isSafeInteger(draft.amountSats) || draft.amountSats <= 0 || draft.amountSats > Math.floor(Number.MAX_SAFE_INTEGER / 1000)) return { ok: false, reason: 'invalidAmount' };
  if (!draft.signer) return { ok: false, reason: 'noSigner' };
  if (!draft.lud16?.trim()) return { ok: false, reason: 'noAddress' };
  return { ok: true, zap: { ...draft, lud16: draft.lud16, signer: draft.signer } };
}

export interface ZapResult {
  /**
   * Set when the payment went through but the in-channel marker could not be
   * posted: the relay's own reason, or `MARKER_NO_BRIDGE`.
   */
  markerError: string | null;
}

/**
 * Pays the zap, then posts its marker. Throws only while no money has moved,
 * or with an uncertain outcome when the wallet went silent
 * after the request was sent (the UI must not offer a retry then: a retry
 * asks for a fresh invoice, which would pay twice). Once the payment
 * succeeds the result is always a success, with `markerError` set if the
 * marker could not be posted.
 */
const attempts = new Map<string, { current: () => boolean; uncertain: boolean }>();

export async function sendZap(zap: ReadyZap): Promise<ZapResult> {
  for (const [key, attempt] of attempts) if (!attempt.current()) attempts.delete(key);
  const key = `${zap.signer.pubkey}:${zap.recipient.messageId || zap.recipient.recipientPubkey}`;
  const previous = attempts.get(key);
  if (previous) throw new ZapError(previous.uncertain ? 'unconfirmed' : 'pending');
  const session = captureActiveSession(zap.signer.pubkey);
  if (!session) throw new ZapError('noSigner');
  const attempt = { current: () => session.isCurrent(), uncertain: false };
  attempts.set(key, attempt);
  let unsubscribe: (() => void) | undefined;
  let post: ReturnType<typeof watchPostZap> = null;
  try {
    const bridge = getBridgeImpl();
    if (!bridge) throw new ZapError('noSigner');
    const relay = normalizeRelayUrl(zap.currentRelay ?? '');
    post = watchPostZap(zap.recipient, zap.signer.pubkey);
    // A switch away and back during an external signature also retires the
    // confirmation. Comparing only at the end of the await would miss it.
    let switched = false;
    unsubscribe = bridge.currentRelayUrl.subscribe(url => {
      if (normalizeRelayUrl(url) !== relay) switched = true;
    });
    const assertCurrent = () => {
      session.assertCurrent();
      if (post && !post.current()) throw new ZapError('postChanged');
      if ((!post && !relay) || switched || normalizeRelayUrl(bridge.currentRelayUrl.get()) !== relay) {
        throw new ZapError('serverChanged');
      }
    };
    assertCurrent();
    if (zap.recipient.post) {
      const { verifiedActionTarget } = await import('@/services/social/note-preview');
      assertCurrent();
      const { note, scope } = zap.recipient.post;
      if (!await verifiedActionTarget(note, scope)) throw new ZapError('postChanged');
      assertCurrent();
    }
    const profile = await bridge.refreshUserMetadata(zap.recipient.recipientPubkey);
    assertCurrent();
    if (!profile?.lud16) throw new ZapError('noAddress');
    if (profile.lud16 !== zap.lud16) throw new ZapError('addressChanged');
    const relays = post?.relays ?? (zap.currentRelay && isImportableRelayUrl(zap.currentRelay) ? [zap.currentRelay] : []);
    if (!relays.length) throw new ZapError('serverChanged');
    return await payZap(zap, relays, () => {
      assertCurrent();
      const current = bridge.userMetadata.get()[zap.recipient.recipientPubkey];
      if (current && current.lud16 !== zap.lud16) throw new ZapError('addressChanged');
    });
  } catch (error) {
    if (mayHavePaid(error) || (error instanceof ZapError && error.code === 'unconfirmed')) attempt.uncertain = true;
    throw error;
  } finally {
    post?.stop();
    unsubscribe?.();
    if (!attempt.uncertain && attempts.get(key) === attempt) attempts.delete(key);
  }
}

async function payZap(zap: ReadyZap, relays: string[], assertCurrent: () => void): Promise<ZapResult> {
  // One correlation ID per user attempt; never log invoice, event, account or error payloads.
  const attempt = crypto.randomUUID();
  const step = async <T>(stage: string, action: () => Promise<T>): Promise<T> => {
    const trace = (status: string, code: string | null = null) => {
      if (process.env.NODE_ENV === 'development') console.info('[zap]', { attempt, stage, status, code });
    };
    trace('start');
    try {
      const result = await action();
      trace('complete');
      return result;
    } catch (error) {
      trace('failed', errorCodeOf(error));
      throw error;
    }
  };
  const wallet = await step('wallet-connect', () => connectWallet(zap.signer.pubkey));
  if (!wallet) throw new ZapError('noWallet');

  assertCurrent();
  const amountMsats = zap.amountSats * 1000;
  const { invoice, zapRequest } = await step('invoice', () => requestZapInvoice({
    getPublicKey: async () => zap.signer.pubkey,
    signEvent: async (template) => {
      assertCurrent();
      const signed = await step('sign-zap', () => zap.signer.signEvent(template));
      assertCurrent();
      return signed;
    },
  }, {
    recipientPubkey: zap.recipient.recipientPubkey,
    lud16: zap.lud16,
    eventId: zap.recipient.messageId ?? undefined,
    amountMsats,
    relays,
    comment: zap.comment.trim() || undefined,
  }));

  assertCurrent();
  await step(`payment-${wallet.kind}`, async () => {
    try {
      const result = await wallet.pay(invoice);
      // A WebLN extension can disappear while awaiting its response. An
      // empty reply is neither permission to retry nor a paid announcement.
      if (wallet.kind === 'webln' && (typeof result.preimage !== 'string' || !result.preimage.trim())) throw new ZapError('unconfirmed');
    } catch (error) {
      // Extension errors can come from another realm, including DOMException.
      if (wallet.kind === 'webln' && error && typeof error === 'object' && 'name' in error && error.name === 'TimeoutError') {
        throw new ZapError('unconfirmed');
      }
      throw error;
    }
  });
  // Public receipts come from the recipient's LNURL service. Nothing from
  // this payment (including its invoice) belongs on a community relay.
  if (zap.recipient.post) return { markerError: null };
  try { assertCurrent(); }
  catch { return { markerError: getBridgeImpl() ? 'not-logged-in' : MARKER_NO_BRIDGE }; }
  return step('channel-marker', () => postZapMarker(zap, { invoice, zapRequest, amountMsats }));
}

async function postZapMarker(
  zap: ReadyZap,
  paid: { invoice: string; zapRequest: unknown; amountMsats: number },
): Promise<ZapResult> {
  const { recipient } = zap;
  if (recipient.post) return { markerError: null };
  const tags: string[][] = [
    ...(recipient.messageId ? [['e', recipient.messageId]] : []),
    ['p', recipient.recipientPubkey],
    ['h', recipient.groupId],
    ['amount', String(paid.amountMsats), 'msat'],
    ['bolt11', paid.invoice],
    ['description', JSON.stringify(paid.zapRequest)],
  ];
  const bridge = getBridgeImpl();
  // The money has already moved. Reporting this as a failed zap would invite
  // the user to press Zap again and pay twice.
  if (!bridge) return { markerError: MARKER_NO_BRIDGE };
  try {
    await bridge.publishEvent({ kind: KIND_REACTION, content: '⚡', tags });
    return { markerError: null };
  } catch (e) {
    // A code when the bridge gave one, so the toast can say it in the reader's language.
    return { markerError: codeOrMessage(e) };
  }
}
