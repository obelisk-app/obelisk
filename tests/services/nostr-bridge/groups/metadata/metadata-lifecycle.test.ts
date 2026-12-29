import { beforeEach, describe, expect, it, vi } from 'vitest';
import { finalizeEvent, generateSecretKey, type Event as NostrEvent } from 'nostr-tools';
import { GroupMetadataModule, type GroupMetadataContext } from '@/services/nostr-bridge/groups/metadata/metadata';
import { StateStore } from '@/services/nostr-bridge/common/state-store';
import { cacheGet, cacheSet } from '@/services/nostr-bridge/cache/cache';
import { KIND_GROUP_DELETE, KIND_GROUP_METADATA } from '@/constants/nostr/nip-kinds';
import { groupFixture } from '@tests/support/mocks/nostr-bridge';

const RELAY = 'wss://a.example';
const metadata = (): NostrEvent => ({ id: 'meta', pubkey: 'relay', sig: '', kind: KIND_GROUP_METADATA, created_at: 10, content: '', tags: [['d', 'room'], ['name', 'Private room'], ['private'], ['hidden']] });
const deletion = (): NostrEvent => finalizeEvent({ kind: KIND_GROUP_DELETE, tags: [['h', 'room']], created_at: 20, content: '' }, generateSecretKey());

function setup() {
  const ctx = {
    currentRelayUrl: new StateStore(RELAY), relays: () => [RELAY], session: () => null,
    track: vi.fn(), subscribeWatched: vi.fn(), queryRelaysWithConfidence: vi.fn(), signAndPublish: vi.fn(),
  } satisfies GroupMetadataContext;
  const deleted = vi.fn();
  const metadataModule = new GroupMetadataModule(ctx, { recordCreator: vi.fn(), onGroupDiscovered: vi.fn(), onGroupDeleted: deleted });
  return { metadataModule, ctx, deleted };
}

beforeEach(() => localStorage.clear());

describe('group lifecycle', () => {
  it('preserves ordinary subchannels but blocks long cycles and adding to a legacy third level', async () => {
    const { metadataModule: channels, ctx } = setup();
    const root = groupFixture({ id: 'root', kind: 'text' });
    const middle = { ...groupFixture({ id: 'middle' }), parent: root.id };
    const leaf = { ...groupFixture({ id: 'leaf' }), parent: middle.id };
    channels.groups.set([root, middle, leaf]);
    await channels.createGroup({ parent: leaf.id, kind: 'text' });
    expect(ctx.signAndPublish).toHaveBeenCalledTimes(2);
    const error = { code: 'nested-publications' };
    await expect(channels.editGroupMetadata({ groupId: root.id, parent: leaf.id })).rejects.toMatchObject(error);
    await expect(channels.createGroup({ parent: middle.id, topics: [] })).rejects.toMatchObject(error);
    channels.groups.set([{ ...root, kind: 'forum' }, middle, leaf]);
    await expect(channels.createGroup({ parent: leaf.id })).rejects.toMatchObject(error);
    expect(ctx.signAndPublish).toHaveBeenCalledTimes(2);
  });

  it('checks the generated child id and the original parent type between the two signatures', async () => {
    for (const change of ['demotion', 'grandchild']) {
      const { metadataModule: channels, ctx } = setup();
      const board = groupFixture({ id: 'board', kind: 'forum' });
      channels.groups.set([board]);
      ctx.signAndPublish.mockImplementationOnce(async ({ tags }) => {
        channels.groups.set(change === 'demotion' ? [{ ...board, kind: 'text' }] :
          [board, { ...groupFixture({ id: 'third' }), parent: tags[0][1] }]);
      });
      await expect(channels.createGroup({ parent: board.id, kind: 'text' })).rejects.toMatchObject({ code: 'nested-publications' });
      expect(ctx.signAndPublish).toHaveBeenCalledOnce();
    }
  });

  it('rejects a third level before signing, including converting the root of an existing tree', async () => {
    const { metadataModule: channels, ctx } = setup();
    const root = groupFixture({ id: 'root', kind: 'text' });
    const thread = { ...groupFixture({ id: 'thread', kind: 'text' }), parent: root.id };
    const below = { ...groupFixture({ id: 'below', kind: 'text' }), parent: thread.id };
    channels.groups.set([root, thread, below]);
    const error = { code: 'nested-publications' };
    await expect(channels.editGroupMetadata({ groupId: root.id, kind: 'forum' })).rejects.toMatchObject(error);
    await expect(channels.editGroupMetadata({ groupId: thread.id, kind: 'forum' })).rejects.toMatchObject(error);
    channels.groups.set([{ ...root, kind: 'forum' }, thread]);
    await expect(channels.createGroup({ parent: thread.id })).rejects.toMatchObject(error);
    await expect(channels.editGroupMetadata({ groupId: root.id, parent: thread.id })).rejects.toMatchObject(error);
    channels.groups.set([{ ...root, kind: 'forum' }, { ...thread, kind: 'forum' }, below]);
    await expect(channels.editGroupMetadata({ groupId: thread.id, kind: 'text' })).rejects.toMatchObject(error);
    channels.groups.set([thread]);
    await expect(channels.editGroupMetadata({ groupId: thread.id, kind: 'voice' })).rejects.toMatchObject(error);
    expect(ctx.signAndPublish).not.toHaveBeenCalled();
  });

  it('never configures a discussion on another relay with a matching parent id', async () => {
    const { metadataModule: channels, ctx } = setup();
    channels.groups.set([groupFixture({ id: 'board', kind: 'forum' })]);
    ctx.signAndPublish.mockImplementationOnce(async () => { ctx.currentRelayUrl.set('wss://b.example'); });
    await expect(channels.createGroup({ kind: 'text', parent: 'board' })).rejects.toMatchObject({ name: 'AbortError' });
    expect(ctx.signAndPublish).toHaveBeenCalledOnce();
  });

  it('stops before configuration when the Publications parent disappears during creation', async () => {
    const { metadataModule: channels, ctx } = setup();
    channels.groups.set([groupFixture({ id: 'board', kind: 'forum' })]);
    ctx.signAndPublish.mockImplementationOnce(async () => { channels.groups.set([]); });
    await expect(channels.createGroup({ kind: 'text', parent: 'board' })).rejects.toMatchObject({ code: 'nested-publications' });
    expect(ctx.signAndPublish).toHaveBeenCalledOnce();
  });

  it('ignores a delayed private metadata query after A -> B -> A', async () => {
    const { metadataModule, ctx } = setup();
    let resolve!: (value: { events: NostrEvent[]; complete: boolean }) => void;
    ctx.queryRelaysWithConfidence.mockReturnValue(new Promise((done) => { resolve = done; }));
    const pending = metadataModule.fetchGroupMetadata('room');
    metadataModule.clearGroups();
    ctx.currentRelayUrl.set('wss://b.example');
    metadataModule.clearGroups();
    ctx.currentRelayUrl.set(RELAY);
    resolve({ events: [metadata()], complete: true });
    expect(await pending).toBe(false);
    expect(metadataModule.groups.get()).toEqual([]);
    expect(cacheGet(RELAY, KIND_GROUP_METADATA, 'room')).toBeNull();
  });

  it('removes a deleted channel, purges its cache and blocks stale metadata after reload', () => {
    const { metadataModule, deleted } = setup();
    metadataModule.ingest(metadata());
    expect(metadataModule.groups.get()).toHaveLength(1);
    metadataModule.ingest(deletion());
    expect(metadataModule.groups.get()).toEqual([]);
    expect(deleted).toHaveBeenCalledWith('room');
    expect(cacheGet(RELAY, KIND_GROUP_METADATA, 'room')).toBeNull();
    metadataModule.ingest({ ...metadata(), created_at: 30 });
    expect(metadataModule.groups.get()).toEqual([]);
    metadataModule.clearGroups();
    cacheSet(RELAY, KIND_GROUP_METADATA, 'room', { group: { id: 'room', isPublic: true }, createdAt: 10 });
    metadataModule.seedFromCache(RELAY, (kind) => [KIND_GROUP_DELETE, KIND_GROUP_METADATA].includes(kind) ? ['room'] : []);
    expect(metadataModule.isDeleted('room')).toBe(true);
    expect(metadataModule.groups.get()).toEqual([]);
    metadataModule.clearGroups();
    expect(metadataModule.isDeleted('room')).toBe(false);
  });

  it('ignores deletion events without a group target', () => {
    const { metadataModule, deleted } = setup();
    metadataModule.ingest(metadata());
    metadataModule.ingest({ ...deletion(), tags: [] });
    metadataModule.ingest({ ...JSON.parse(JSON.stringify(deletion())), sig: '0'.repeat(128) });
    expect(metadataModule.groups.get()).toHaveLength(1);
    expect(deleted).not.toHaveBeenCalled();
  });
});
