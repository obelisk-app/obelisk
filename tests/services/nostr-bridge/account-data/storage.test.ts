import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openAccountStorage } from '@/services/nostr-bridge/account-data/storage';
import { ACCOUNT_DATA_DB, ACCOUNT_DATA_STORE } from '@/constants/nostr-bridge/account-data';
import { listRecords, openStore, putRecord } from '@/lib/crypto/vault-idb';
import { openSessionVault } from '@/lib/crypto/session-vault';

beforeEach(() => { vi.stubGlobal('indexedDB', new IDBFactory()); });
afterEach(() => { vi.unstubAllGlobals(); });

describe('Encrypted account storage', () => {
  it('seals values, hides preference keys, survives session key rotation and isolates accounts', async () => {
    const storage = await openAccountStorage('a'.repeat(64), () => {});
    const key = 'community-private-identifier';
    await storage.setItem(key, 'private-preferences');
    const db = await openStore(indexedDB, ACCOUNT_DATA_DB, ACCOUNT_DATA_STORE);
    const records = await listRecords(db, ACCOUNT_DATA_STORE, '');
    db.close();
    expect(JSON.stringify(records)).not.toContain(key);
    expect(JSON.stringify(records)).not.toContain('private-preferences');
    await (await openSessionVault()).rotate();
    const restored = await openAccountStorage('a'.repeat(64), () => {});
    expect(await restored.getItem(key)).toBe('private-preferences');
    expect(await (await openAccountStorage('b'.repeat(64), () => {})).getItem(key)).toBeNull();
  });

  it('rejects moved ciphertext and rejects stale session writes', async () => {
    let active = true;
    const storage = await openAccountStorage('a'.repeat(64), () => { if (!active) throw new Error('retired'); });
    await storage.setItem('one', 'first secret');
    await storage.setItem('two', 'second secret');
    const db = await openStore(indexedDB, ACCOUNT_DATA_DB, ACCOUNT_DATA_STORE);
    const records = await listRecords(db, ACCOUNT_DATA_STORE, '');
    await putRecord(db, ACCOUNT_DATA_STORE, records[0][0], records[1][1]);
    db.close();
    const results = await Promise.allSettled([storage.getItem('one'), storage.getItem('two')]);
    expect(results.filter(result => result.status === 'rejected')).toHaveLength(1);
    active = false;
    await expect(storage.setItem('three', 'stale secret')).rejects.toThrow('retired');
    await expect(storage.getItem('two')).rejects.toThrow('retired');
  });
});
