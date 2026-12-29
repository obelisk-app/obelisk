/**
 * The channel commands: create (kind 9007, then the kind 9002 that names
 * it) and edit metadata (kind 9002). Split from `./metadata.ts` (round 16)
 * so that file holds the store and its ingest.
 */
import { KIND_GROUP_CREATE, KIND_GROUP_EDIT_METADATA } from '@/constants/nostr/nip-kinds';
import { CodedError } from '@/utils/errors/codes';
import { allowsChannelKind, isPublicationRoot } from '@/utils/chat/channel/channel-hierarchy';
import type { JsGroup } from '../../common/types';
import type { BridgeContext } from '../../facade/context';
import { editMetadataTags, type EditGroupMetadataOptions } from './metadata-tags';

export type MetadataCommandsContext = Pick<BridgeContext, 'session' | 'signAndPublish'>;

/** A 9002 patch can retain the previous type or parent. Check both together. */
export function assertChannelPlacement(groups: readonly JsGroup[], opts: EditGroupMetadataOptions, creating: boolean, discussion: boolean) {
  if (!opts.parent && !opts.kind) return;
  const current = creating ? undefined : groups.find(g => g.id === opts.groupId);
  const parent = opts.parent || current?.parent;
  const kind = opts.kind ?? current?.kind ?? 'text';
  if (current && parent === current.parent && kind === current.kind) return;
  const invalid = () => new CodedError('nested-publications', 'Discussions must be directly under the original Publications channel');
  if (!creating && !current) throw invalid();
  const source = current ?? { id: opts.groupId, parent: null, kind: 'text' };
  if (!allowsChannelKind(groups, source, kind)) throw invalid();
  if (!parent || parent === current?.parent) return;
  const byId = new Map(groups.map(g => [g.id, g]));
  const container = byId.get(parent);
  if (!container || parent === opts.groupId || kind === 'forum') throw invalid();
  if (discussion || container.kind === 'forum') {
    if (kind !== 'text' || !isPublicationRoot(container) || groups.some(g => g.parent === opts.groupId)) throw invalid();
    return;
  }
  // Ordinary chains may be deep. Never extend a cycle or a legacy third level.
  const seen = new Set([opts.groupId]);
  for (let id: string | null = parent; id; ) {
    const ancestor = byId.get(id);
    if (!ancestor || seen.has(id) || ancestor.kind === 'forum') throw invalid();
    seen.add(id);
    id = ancestor.parent;
  }
}

export async function editGroupMetadata(ctx: MetadataCommandsContext, opts: EditGroupMetadataOptions): Promise<void> {
  await ctx.signAndPublish({
    kind: KIND_GROUP_EDIT_METADATA,
    content: '',
    tags: editMetadataTags(opts),
    created_at: Math.floor(Date.now() / 1000),
  });
}

/** Create the channel, record us as its creator, then name it; resolves to the new id. */
export async function createGroup(
  ctx: MetadataCommandsContext,
  recordCreator: (groupId: string, pubkey: string) => void,
  opts: EditGroupMetadataOptions,
): Promise<string> {
  const { groupId } = opts;
  await ctx.signAndPublish({
    kind: KIND_GROUP_CREATE,
    content: '',
    tags: [['h', groupId]],
    created_at: Math.floor(Date.now() / 1000),
  });
  // Keep the channel discoverable while waiting for the relay's echo.
  // The creator record is independent of the current 39001 admin roster.
  const session = ctx.session();
  if (session) recordCreator(groupId, session.pubKeyHex);
  await editGroupMetadata(ctx, { ...opts, groupId });
  return groupId;
}
