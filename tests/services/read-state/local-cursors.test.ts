import { LOCAL_READ_CURSOR_DB } from '@/constants/read-state/sync-options';
import { openStore, putRecord } from '@/lib/crypto/vault-idb';
import { waitFor } from '@testing-library/react';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, expect, it, vi } from 'vitest';
import { hydrateLocalCursors, startLocalCursorSync } from '@/services/read-state/local-cursors';
import { ensureReadStateStoreForAccount, useReadStateStore } from '@/store/read-state';
import { relayChannelKey } from '@/utils/chat/channel/relay-channel-key';

afterEach(() => {
  useReadStateStore.getState().reset();
  ensureReadStateStoreForAccount(null);
  vi.unstubAllGlobals();
});

it('recovers both cursor advances when two tab lifetimes write from stale in-memory state', async () => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.stubGlobal('BroadcastChannel', undefined);
  const first = relayChannelKey('wss://first.test', 'general');
  const second = relayChannelKey('wss://second.test', 'general');

  ensureReadStateStoreForAccount('reader');
  const stopFirst = startLocalCursorSync('reader');
  useReadStateStore.getState().applyRemoteState({ reactionHistory: { [first]: { '🔥': 10000 } } });
  useReadStateStore.getState().readChannelRows(first, { a: 200 }, 200, ['a']);
  useReadStateStore.getState().markAllAsRead([], ['manual'], false);
  const marked = useReadStateStore.getState().groupCursors.manual;
  stopFirst();

  useReadStateStore.getState().reset();
  const stopSecond = startLocalCursorSync('reader');
  try {
    useReadStateStore.getState().applyRemoteState({ reactionHistory: { [first]: { '🔥': 9000, '😂': 11000 }, [second]: { '💎': 12000 } } });
    useReadStateStore.getState().readChannelRows(first, { b: 200 }, 0, ['b']);
    useReadStateStore.getState().readChannelRows(second, { c: 300 }, 300);
    await waitFor(() => {
      expect(useReadStateStore.getState().groupCursors).toEqual({ [first]: 200, [second]: 300, manual: marked });
      expect(useReadStateStore.getState().channelMarkedAt).toEqual({ manual: marked });
      expect(useReadStateStore.getState().channelReads).toEqual({ [first]: { a: 200, b: 200 }, [second]: { c: 300 } });
      expect(useReadStateStore.getState().channelPings).toEqual({ [first]: ['a', 'b'] });
      expect(useReadStateStore.getState().reactionHistory).toEqual({ [first]: { '🔥': 10000, '😂': 11000 }, [second]: { '💎': 12000 } });
    });
  } finally {
    stopSecond();
  }

  ensureReadStateStoreForAccount('other-account');
  const stopOther = startLocalCursorSync('other-account');
  try {
    useReadStateStore.getState().setDmCursor('some-peer', 123);
    await waitFor(() => expect(useReadStateStore.getState().dmCursors['some-peer']).toBe(123));
    expect(useReadStateStore.getState().groupCursors).toEqual({});
    expect(useReadStateStore.getState().channelReads).toEqual({});
    expect(useReadStateStore.getState().channelPings).toBeUndefined();
    expect(useReadStateStore.getState().reactionHistory).toBeUndefined();
    expect(useReadStateStore.getState().channelMarkedAt).toEqual({});
  } finally {
    stopOther();
  }
});

it('updates another tab from the committed database without waiting for a relay', async () => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  const owner = 'same-browser';
  ensureReadStateStoreForAccount(owner);
  const sender = new BroadcastChannel(`${LOCAL_READ_CURSOR_DB}:${owner}`);
  const stop = startLocalCursorSync(owner);
  const key = relayChannelKey('wss://first.test', 'general');
  try {
    const db = await openStore(indexedDB, LOCAL_READ_CURSOR_DB, 'accounts');
    try {
      await putRecord(db, 'accounts', owner, { groupCursors: { [key]: 325 } });
    } finally {
      db.close();
    }
    sender.postMessage('updated');
    await waitFor(() => expect(useReadStateStore.getState().groupCursors[key]).toBe(325));
    const relay = 'wss://first.test';
    useReadStateStore.getState().setGroupSync(relay, true);
    sender.postMessage({ type: 'group-sync', relay, enabled: 'paused' });
    await waitFor(() => expect(useReadStateStore.getState().groupSync?.[relay]).toBe('paused'));
    sender.postMessage({ type: 'group-sync', relay, enabled: false });
    sender.postMessage({ type: 'group-sync', relay, enabled: 'paused' });
    sender.postMessage({ type: 'group-sync', relay: 'wss://other.test', enabled: true });
    await waitFor(() => expect(useReadStateStore.getState().groupSync?.['wss://other.test']).toBe(1));
    await waitFor(() => expect(useReadStateStore.getState().groupSync?.[relay]).toBe(0));
    expect(useReadStateStore.getState().groupCursors[key]).toBe(325);
  } finally {
    stop();
    sender.close();
  }
});

it('ignores another account hydrating before the old tab listener is disposed', async () => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.stubGlobal('BroadcastChannel', undefined);
  ensureReadStateStoreForAccount('prior-account');
  const stop = startLocalCursorSync('prior-account');
  ensureReadStateStoreForAccount('replacement-account');
  useReadStateStore.getState().setDmCursor('replacement-peer', 100);
  stop();

  ensureReadStateStoreForAccount('prior-account');
  await hydrateLocalCursors('prior-account', () => {});
  expect(useReadStateStore.getState().dmCursors['replacement-peer']).toBeUndefined();
});
