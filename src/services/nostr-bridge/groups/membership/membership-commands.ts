/**
 * The NIP-29 membership commands a user or an admin sends: join and leave
 * requests, put-user (with roles), remove-user and remove-permission. Each
 * is one signed event on the active relay; the relay's next 39001 / 39002
 * is what changes the lists. Pure move from `groups/membership.ts`.
 */
import {
  KIND_GROUP_JOIN_REQUEST,
  KIND_GROUP_LEAVE_REQUEST,
  KIND_GROUP_PUT_USER,
  KIND_GROUP_REMOVE_PERMISSION,
  KIND_GROUP_REMOVE_USER,
  KIND_GROUP_SET_ROLES,
  KIND_GROUP_MEMBERS,
} from '@/constants/nostr/nip-kinds';
import { fetchRelayInfo } from '@/services/relay/relay-info';
import { CodedError } from '@/utils/errors/codes';
import { getTag, getAllTags } from '../../common/event-tags';
import type { BridgeContext } from '../../facade/context';

export type ChannelAction = 'grant-editor' | 'revoke-editor' | 'ban' | 'unban';

export class MembershipCommands {
  constructor(private readonly ctx: Pick<BridgeContext, 'signAndPublish' | 'relays' | 'session' | 'queryRelaysWithConfidence'>) {}

  async joinGroup(groupId: string, code?: string): Promise<void> {
    const relay = this.ctx.relays()[0];
    const joined = await this.ctx.signAndPublish({
      kind: KIND_GROUP_JOIN_REQUEST,
      content: '',
      tags: code === undefined ? [['h', groupId]] : [['h', groupId], ['code', code]],
      created_at: Math.floor(Date.now() / 1000),
    });
    // A relay can accept a request without admitting its author. Only a
    // fresh roster from this relay can unlock the queued first message.
    const info = await fetchRelayInfo(relay);
    const current = () => this.ctx.relays()[0] === relay && this.ctx.session()?.pubKeyHex === joined.pubkey;
    const author = info?.pubkey;
    for (const delay of [0, 350, 900, 1300]) {
      if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
      if (!current()) break;
      const { events, complete } = await this.ctx.queryRelaysWithConfidence([relay], {
        kinds: [KIND_GROUP_MEMBERS], '#d': [groupId], ...(author ? { authors: [author] } : {}),
      }, 1500, { cache: 'bypass' });
      const latest = events.filter((e) => e.kind === KIND_GROUP_MEMBERS && getTag(e, 'd') === groupId
        && (!author || e.pubkey === author)).sort((a, b) => b.created_at - a.created_at || a.id.localeCompare(b.id))[0];
      if (complete && current() && latest && getAllTags(latest, 'p').includes(joined.pubkey)) return;
    }
    throw new CodedError('channel-pending', 'Channel membership not confirmed');
  }

  async channelAction(groupId: string, pubkey: string, action: ChannelAction, relayKey: string): Promise<void> {
    const relay = this.ctx.relays()[0];
    const session = this.ctx.session();
    const info = await fetchRelayInfo(relay, 60_000);
    if (!info?.publicEditors || !relayKey || info.pubkey !== relayKey || this.ctx.relays()[0] !== relay || this.ctx.session() !== session) {
      throw new CodedError('channel-denied', 'Channel action unavailable');
    }
    await this.ctx.signAndPublish({
      kind: KIND_GROUP_SET_ROLES, content: '', created_at: Math.floor(Date.now() / 1000),
      tags: [['h', groupId], ['channel-action', action, pubkey, relayKey], ['request', crypto.randomUUID()]],
    });
  }

  async leaveGroup(groupId: string): Promise<void> {
    await this.ctx.signAndPublish({
      kind: KIND_GROUP_LEAVE_REQUEST,
      content: '',
      tags: [['h', groupId]],
      created_at: Math.floor(Date.now() / 1000),
    });
  }

  async putUser(
    groupId: string,
    pubkey: string,
    roles?: ReadonlyArray<string>,
    opts?: { quiet?: boolean },
  ): Promise<void> {
    const pTag: string[] = ['p', pubkey];
    if (roles && roles.length > 0) pTag.push(...roles);
    await this.ctx.signAndPublish(
      {
        kind: KIND_GROUP_PUT_USER,
        content: '',
        tags: [['h', groupId], pTag],
        created_at: Math.floor(Date.now() / 1000),
      },
      [],
      opts,
    );
  }

  async removeUser(groupId: string, pubkey: string): Promise<void> {
    await this.ctx.signAndPublish({
      kind: KIND_GROUP_REMOVE_USER,
      content: '',
      tags: [['h', groupId], ['p', pubkey]],
      created_at: Math.floor(Date.now() / 1000),
    });
  }

  async removePermission(
    groupId: string,
    pubkey: string,
    permissions: ReadonlyArray<string>,
  ): Promise<void> {
    if (permissions.length === 0) return;
    const demote = permissions.length === 1 && permissions[0] === 'admin';
    const pTag: string[] = ['p', pubkey, ...(demote ? ['member'] : permissions)];
    await this.ctx.signAndPublish({
      kind: demote ? KIND_GROUP_SET_ROLES : KIND_GROUP_REMOVE_PERMISSION,
      content: '',
      tags: [['h', groupId], pTag],
      created_at: Math.floor(Date.now() / 1000),
    });
  }
}
