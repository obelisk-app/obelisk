import type { JsMessage } from '@/services/nostr-bridge';
import { channelReadTest, type ChannelSeen } from '@/utils/chat/channel/channel-reads';

export type ChannelInitialAnchor =
  | { readonly kind: 'bottom' }
  | { readonly kind: 'message'; readonly messageId: string };

export function channelCursorHasReadLatest(
  messages: ReadonlyArray<Pick<JsMessage, 'createdAt' | 'pubkey'>>,
  cursorMs: number | null | undefined,
  ownPubkey: string | null | undefined,
): boolean {
  if (!cursorMs || cursorMs <= 0 || messages.length === 0) return false;
  return !messages.some((message) =>
    message.createdAt * 1000 > cursorMs && (!ownPubkey || message.pubkey !== ownPubkey));
}

export function channelInitialAnchorFromCursor(
  messages: ReadonlyArray<Pick<JsMessage, 'id' | 'createdAt' | 'pubkey'>>,
  cursorMs: number | null | undefined,
  ownPubkey: string | null | undefined,
  seen?: ChannelSeen,
): ChannelInitialAnchor {
  if (!cursorMs || cursorMs <= 0 || messages.length === 0) return { kind: 'bottom' };

  const read = channelReadTest(cursorMs, seen);
  for (const message of messages) {
    if (read(message)) continue;
    if (ownPubkey && message.pubkey === ownPubkey) continue;
    return { kind: 'message', messageId: message.id };
  }

  return { kind: 'bottom' };
}
