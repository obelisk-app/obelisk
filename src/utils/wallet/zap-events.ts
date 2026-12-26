import { KIND_REACTION, KIND_ZAP_RECEIPT } from '@/constants/nostr/nip-kinds';
import { tagValue } from '@/utils/social/note-tags';
import { parseBolt11 } from './bolt11';
import { verifyEvent, type Event as NostrEvent } from 'nostr-tools/pure';
import { validateZapReceipt, type RawNostrEvent } from '@nostr-wot/wallet';

export interface ReceiptEntry {
  dedupeKey: string;
  receipt: boolean;
  messageId: string;
  senderPubkey: string;
  amountMsat: number;
}

/** Use the same invoice checks before payment and when reading receipts.
 * A valid checksum and payment hash do not prove settlement. */
export function zapInvoiceMsats(invoice: string): number | null {
  if (invoice.length < 180 || invoice.length > 16384 || !/^lnbc\d/i.test(invoice)) return null;
  try {
    const { amountMsats, paymentHash } = parseBolt11(invoice);
    return Number.isSafeInteger(amountMsats) && /^[a-f0-9]{64}$/i.test(paymentHash) ? amountMsats : null;
  } catch { return null; }
}

const AMOUNTS = new Set(['amount', 'msat', 'msats', 'millisats', 'sat', 'sats']);

/** Even a malformed announcement must never appear as a toggleable emoji. */
export function isZapMarker(ev: RawNostrEvent): boolean {
  return ev.kind === KIND_REACTION && (ev.content === '⚡' || ev.content === '⚡️')
    && ev.tags.some(t => t[0] === 'bolt11' || AMOUNTS.has(t[0]));
}

function zapMsats(ev: RawNostrEvent): number {
  const amounts = ev.tags.filter(t => AMOUNTS.has(t[0]));
  if (amounts.length > 1) return 0;
  let declared: number | undefined;
  if (amounts.length) {
    const [name, value, unit] = amounts[0];
    if (!/^\d+$/.test(value)) return 0;
    const units = unit?.toLowerCase() || name;
    if (['sat', 'sats', 'satoshi', 'satoshis'].includes(units)) declared = Number(value) * 1000;
    else if (['amount', 'msat', 'msats', 'millisat', 'millisats', 'millisatoshi', 'millisatoshis'].includes(units)) declared = Number(value);
    else return 0;
    if (!Number.isSafeInteger(declared)) return 0;
  }
  if (!ev.tags.some(t => t[0] === 'bolt11')) return ev.kind === KIND_REACTION ? declared ?? 0 : 0;
  const amount = zapInvoiceMsats(tagValue(ev, 'bolt11') ?? '') ?? 0;
  return declared === undefined || declared === amount ? amount : 0;
}

/** Outer events come from the verified relay stream. Bind both layers to
 * the actual message and author. A receipt is not a wallet balance check. */
export function messageZapEntry(ev: RawNostrEvent, authors: ReadonlyMap<string, string>, group: string): ReceiptEntry | null {
  const messageId = tagValue(ev, 'e');
  const recipient = messageId && authors.get(messageId);
  if (!messageId || !recipient || ev.tags.length > 128 || ev.content.length > 512 || tagValue(ev, 'p') !== recipient
    || ev.tags.some(t => t[0] === 'h' && t[1] !== group)
    || ['p', 'P', 'e', 'h', 'bolt11', 'description', 'amount'].some(key => ev.tags.filter(t => t[0] === key).length > 1)) return null;
  if (ev.kind !== KIND_ZAP_RECEIPT && !isZapMarker(ev)) return null;
  const amountMsat = zapMsats(ev);
  if (amountMsat < 1000) return null;
  if (ev.kind === KIND_REACTION) return {
    dedupeKey: tagValue(ev, 'bolt11')?.toLowerCase() || ev.id,
    receipt: false, messageId, senderPubkey: ev.pubkey, amountMsat,
  };
  try {
    const description = tagValue(ev, 'description');
    if (!description || description.length > 16384) return null;
    const request = JSON.parse(description) as NostrEvent;
    const receipt = validateZapReceipt(ev, recipient);
    if (!receipt || !Number.isSafeInteger(receipt.amountMsat) || !verifyEvent(request)
      || tagValue(request, 'e') !== messageId || tagValue(request, 'amount') !== String(receipt.amountMsat)
      || request.tags.some(t => t[0] === 'h' && t[1] !== group) || request.tags.filter(t => t[0] === 'h').length > 1
      || ['p', 'e', 'amount'].some(key => request.tags.filter(t => t[0] === key).length !== 1)
      || ev.tags.some(t => t[0] === 'P' && t[1] !== request.pubkey)
      || amountMsat !== receipt.amountMsat) return null;
    return { dedupeKey: receipt.bolt11.toLowerCase(), receipt: true, messageId,
      senderPubkey: receipt.senderPubkey, amountMsat: receipt.amountMsat };
  } catch { return null; }
}

