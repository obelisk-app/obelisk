/**
 * One decrypted DM into its thread (round 4 plan, step 15): dedupe by id,
 * replace our own optimistic placeholder in place, and raise the inbox card
 * for an incoming message the user is not watching. Both protocols' ingest
 * paths end here. Pure move from `client.ts` (`ingestDM`).
 */
import { translate } from '@/i18n/runtime';
import type { DMProtocol } from '@/store/chat/dm';
import { useNotificationsStore } from '@/store/notifications';
import { isUserWatchingDM } from '@/services/read-state/read-gates';
import { announceIncoming } from '@/services/notifications/alert';
import type { JsDmFile } from '@/utils/attachments/dm-file';
import type { BridgeContext } from '../facade/context';
import { dmTagExtras } from '../common/event-tags';
import type { JsDirectMessage } from '../common/types';

export interface IngestDmParams {
  id: string;
  createdAt: number;
  plaintext: string;
  outgoing: boolean;
  counterparty: string;
  protocol: DMProtocol;
  pq: boolean;
  /** Event id to attribute the notification card to (the on-the-wire id, the gift wrap's, not the inner rumor's, for NIP-17). */
  notifyId: string;
  file?: JsDmFile;
  /** Rumor tags (NIP-17 only), custom emoji and sticker. */
  tags?: ReadonlyArray<ReadonlyArray<string>>;
  raw?: JsDirectMessage['raw'];
}

export type DmThreadContext = Pick<BridgeContext, 'dmsByPeer'>;

export interface DmThreadDeps {
  /** The echo replaced a placeholder: drop its retry args (`dm/send.ts`). */
  forgetPending(clientTag: string): void;
  ensureUserMetadata(pubkey: string): void;
  displayNameFor(pubkey: string): string;
}

function messageFrom({ id, createdAt, plaintext, outgoing, counterparty, protocol, pq, file, tags, raw }: IngestDmParams): JsDirectMessage {
  return {
    id, counterparty, outgoing, content: plaintext, createdAt, protocol, pq,
    ...(file ? { file } : {}),
    ...(tags && !file ? dmTagExtras(plaintext, tags) : {}),
    ...(raw ? { raw } : {}),
  };
}

export class DmThreadModule {
  constructor(
    private readonly ctx: DmThreadContext,
    private readonly deps: DmThreadDeps,
  ) {}

  /** Restore the visible list in one update. No notifications, profile requests,
   * read receipts or writes to the conversation index during offline recovery. */
  restoreHistory(rows: IngestDmParams[], blocked: ReadonlySet<string>): void {
    this.ctx.dmsByPeer.update(current => {
      const byPeer = new Map<string, Map<string, JsDirectMessage>>();
      for (const row of rows) {
        const peer = row.counterparty;
        if (blocked.has(peer)) continue;
        let messages = byPeer.get(peer);
        if (!messages) {
          messages = new Map((current[peer] ?? []).map(message => [message.id, message]));
          byPeer.set(peer, messages);
        }
        if (!messages.has(row.id)) messages.set(row.id, messageFrom(row));
      }
      if (!byPeer.size) return current;
      const next = { ...current };
      for (const [peer, messages] of byPeer) {
        next[peer] = [...messages.values()].sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
      }
      return next;
    });
  }

  /**
   * `replay`: the message comes back from the encrypted store on unlock. It
   * fills its bell card's preview and may restore a card, but never chimes:
   * it is history, not news.
   */
  ingest(params: IngestDmParams, opts: { replay?: boolean } = {}): void {
    const { createdAt, plaintext, outgoing, counterparty, notifyId, file } = params;
    const dm = messageFrom(params);
    let isNew = false;
    let replacedClientTag: string | null = null;
    this.ctx.dmsByPeer.update((all) => {
      const existing = all[counterparty] ?? [];
      if (existing.some((m) => m.id === dm.id)) return all;
      if (outgoing) {
        // See the group messages' ingest for the rationale, replace our own
        // optimistic placeholder in place rather than appending the
        // relay-echoed copy alongside it.
        const pendingIdx = existing.findIndex(
          (m) =>
            m.pending === true
            && m.outgoing === true
            && m.content === plaintext
            && m.createdAt === dm.createdAt,
        );
        if (pendingIdx >= 0) {
          replacedClientTag = existing[pendingIdx].clientTag ?? null;
          const next = [...existing];
          next[pendingIdx] = dm;
          next.sort((a, b) => a.createdAt - b.createdAt);
          isNew = true;
          return { ...all, [counterparty]: next };
        }
      }
      isNew = true;
      return {
        ...all,
        [counterparty]: [...existing, dm].sort((a, b) => a.createdAt - b.createdAt),
      };
    });
    if (replacedClientTag) this.deps.forgetPending(replacedClientTag);
    this.deps.ensureUserMetadata(counterparty);
    // DM notification for incoming DMs the user isn't actively watching.
    // Kept in its own stream, with its own cursor (`inboxLastReadAt`), so
    // clearing DMs never touches channel mentions. Unread *counts* still
    // come from the read-state cursor + bridge `dmsByPeer`; this only
    // pushes a card for the bell / mobile inbox.
    //
    // Relay-agnostic on purpose: DMs are the one thing that runs
    // cross-relay (NIP-65 read+write union), so they are not scoped to
    // the active relay the way mentions are.
    if (outgoing) return;
    // A file message's `content` is a Blossom URL; the card shows the
    // filename instead (or nothing, the UI labels it an attachment). The
    // preview stays in memory: the notifications store never saves it.
    const preview = file ? (file.name ?? '') : plaintext.slice(0, 280);
    const notifications = useNotificationsStore.getState();
    // A card raised while DMs were locked, or saved by an earlier visit,
    // gets its text now and does not ring again.
    if (notifications.fillDmPreview(notifyId, preview)) return;
    if (!isNew || isUserWatchingDM(counterparty)) return;
    const added = notifications.pushDmNotification({
      id: notifyId,
      senderPubkey: counterparty,
      preview,
      createdAt: createdAt * 1000,
    });
    if (added && !opts.replay) this.announce(notifyId, counterparty, createdAt);
  }

  /**
   * A kind-4 DM that arrived while DMs are locked: its sender is on the
   * wire, its text is not opened. The card says "New direct message" from
   * the sender until the person opens their DMs.
   */
  alertLocked(ev: { id: string; pubkey: string; created_at: number }): void {
    if (isUserWatchingDM(ev.pubkey)) return;
    const added = useNotificationsStore.getState().pushDmNotification({
      id: ev.id,
      senderPubkey: ev.pubkey,
      createdAt: ev.created_at * 1000,
    });
    if (added) this.announce(ev.id, ev.pubkey, ev.created_at);
  }

  private announce(notifyId: string, counterparty: string, createdAt: number): void {
    announceIncoming({
      kind: 'dm',
      id: notifyId,
      createdAt: createdAt * 1000,
      title: this.deps.displayNameFor(counterparty),
      // The OS shade is visible to anyone looking at the screen and may be
      // mirrored to other devices; never put DM plaintext there.
      body: translate('common.ping.newDm'),
    });
  }
}
