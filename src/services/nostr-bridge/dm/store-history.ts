import { importRecordKey, openRecord } from '@/lib/crypto/record-cipher';
import type { NipSigner } from '@/types/nostr/nip-signer';
import type { DmStoreDb } from './store-db';
import { isWrappedDmKey, unwrapDmKey } from './store-key';
import { decodeRecord, recordAad } from './store-record';
import type { IngestDmParams } from './thread';

/** Read-only: the caller decides whether to recover unreadable boxes from a relay. */
export async function readStoredHistory(db: DmStoreDb, pubkey: string, key: CryptoKey, current: () => boolean) {
  const boxes = await db.boxes(pubkey);
  const opened: IngestDmParams[] = [];
  const unreadable: string[] = [];
  for (const { wireId, box } of boxes) {
    if (!current()) return;
    try {
      const params = decodeRecord(await openRecord(key, box, recordAad(pubkey, wireId)));
      if (!params || params.notifyId !== wireId) throw new Error('unreadable record');
      opened.push(params);
    } catch {
      unreadable.push(wireId);
    }
  }
  opened.sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
  return { opened, unreadable, key };
}

/** The active inbox can only use an existing key and the in-page signer. A
 * missing key, a corrupt record or a failed read never starts a new store. */
export async function readLocalHistory(db: DmStoreDb, signer: NipSigner, current: () => boolean) {
  const wrapped = await db.wrappedKey(signer.pubkey);
  if (!current() || !isWrappedDmKey(wrapped, signer.pubkey)) return;
  const raw = await unwrapDmKey(signer, wrapped);
  if (!raw) return;
  let key: CryptoKey;
  try {
    if (!current()) return;
    key = await importRecordKey(raw);
  } finally {
    raw.fill(0);
  }
  if (current()) return readStoredHistory(db, signer.pubkey, key, current);
}
