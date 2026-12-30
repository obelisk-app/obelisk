import type { JsDirectMessage } from '@/services/nostr-bridge';
import { formatElapsed } from '@/utils/format/format-elapsed';
import type { Translate } from '@/i18n/keys';

export type DmListTab = 'all' | 'follows' | 'others' | 'unread';

/** One conversation in the list: the peer and the last message. */
export interface DmPeer {
  pubkey: string;
  last: JsDirectMessage | undefined;
  sortKey: number;
}

/** Every conversation, the most recent first. */
export function dmPeers(dms: Readonly<Record<string, ReadonlyArray<JsDirectMessage>>>, known: Readonly<Record<string, number>> = {}): DmPeer[] {
  return [...new Set([...Object.keys(dms), ...Object.keys(known)])]
    .filter((pubkey) => (dms[pubkey]?.length ?? 0) > 0 || pubkey in known)
    .map((pubkey) => {
      const msgs = dms[pubkey] ?? [];
      const last = msgs.reduce<JsDirectMessage | undefined>((latest, message) => !latest || message.createdAt >= latest.createdAt ? message : latest, undefined);
      const sortKey = Math.max(last?.createdAt ?? 0, known[pubkey] ?? 0);
      return { pubkey, last: last?.createdAt === sortKey ? last : undefined, sortKey };
    })
    .sort((a, b) => b.sortKey - a.sortKey);
}

/** The conversations with people the user follows, and the rest, each in order. */
export function splitByFollows(peers: ReadonlyArray<DmPeer>, follows: ReadonlySet<string>, unread?: ReadonlySet<string>): Record<DmListTab, ReadonlyArray<DmPeer>> {
  return {
    all: peers,
    follows: peers.filter((p) => follows.has(p.pubkey)),
    others: peers.filter((p) => !follows.has(p.pubkey)),
    unread: peers.filter((p) => unread?.has(p.pubkey)),
  };
}

/** Attachment content is the encrypted object's address. Only show its type and voice duration. */
export function dmPreview(last: JsDirectMessage | undefined, youPrefix: string, t: Translate): string {
  if (!last) return t('dm.lock.preview');
  const prefix = last.outgoing ? youPrefix : '';
  if (!last.file) return prefix + last.content.replace(/\s+/g, ' ').slice(0, 60);
  const { mimeType, durationSeconds } = last.file;
  if (mimeType.startsWith('audio/') && typeof durationSeconds === 'number') {
    return prefix + t('dm.file.voice', { duration: formatElapsed(durationSeconds * 1000) });
  }
  return prefix + t('dm.file.attachment');
}

/** An unread count as a badge shows it. */
export function unreadBadgeLabel(count: number): string {
  return count > 99 ? '99+' : String(count);
}
