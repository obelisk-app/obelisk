import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import { openSessionVault, isSealedBox } from '@/lib/crypto/session-vault';
import { openStore, getRecord, putRecord } from '@/lib/crypto/vault-idb';
import { ACCOUNT_DATA_DB, ACCOUNT_DATA_STORE, ACCOUNT_DATA_VAULT_PREFIX } from '@/constants/nostr-bridge/account-data';

/** Dedicated account key: normal session-key rotation must not erase preferences. */
export async function openAccountStorage(pubkey: string, assertCurrent: () => void) {
  const vault = await openSessionVault({ keyId: ACCOUNT_DATA_VAULT_PREFIX + pubkey });
  const withDb = async <T>(operation: (db: IDBDatabase) => Promise<T>) => {
    assertCurrent();
    const db = await openStore(indexedDB, ACCOUNT_DATA_DB, ACCOUNT_DATA_STORE);
    try {
      assertCurrent();
      const result = await operation(db);
      assertCurrent();
      return result;
    } finally { db.close(); }
  };
  const slot = (key: string) => `${pubkey}:${bytesToHex(sha256(new TextEncoder().encode(key)))}`;
  return {
    async getItem(key: string) {
      const address = slot(key);
      const box = await withDb(db => getRecord(db, ACCOUNT_DATA_STORE, address));
      if (box === undefined) return null;
      if (!isSealedBox(box)) throw new Error('Invalid account cache record');
      const bytes = await vault.open(box, address);
      assertCurrent();
      return new TextDecoder().decode(bytes);
    },
    async setItem(key: string, value: string) {
      assertCurrent();
      const address = slot(key);
      const box = await vault.seal(new TextEncoder().encode(value), address);
      await withDb(db => putRecord(db, ACCOUNT_DATA_STORE, address, box));
    },
  };
}
