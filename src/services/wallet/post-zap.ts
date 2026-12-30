import { getPreferences, subscribePreferences } from '@/services/preferences/preferences';
import { getBridgeImpl } from '@/services/nostr-bridge';
import { useModerationStore } from '@/store/moderation';
import { useMessageZapStore } from '@/store/chat/message-zap';
import type { ZapRecipient } from '@/types/wallet/zap';
import { normalizePublicRelayUrl } from '@/utils/relay-url/public-relay';
import { replyExpiry } from '@/utils/social/thread-replies';

/** Preserve the exact public destinations throughout the confirmation,
 * including changes reverted while an external signer was open. */
export function watchPostZap(recipient: ZapRecipient, payer: string) {
  if (!recipient.post) return null;
  const { note, scope } = recipient.post;
  const { messageId, recipientPubkey } = recipient;
  const relays = [...scope.relays];
  const author = note.pubkey;
  const bridge = getBridgeImpl();
  const expires = replyExpiry(note);
  const dialog = useMessageZapStore.getState();
  const unchanged = () => {
    const selected = getPreferences().socialRelays;
    return selected.length === relays.length && relays.every((url, i) => url === selected[i]);
  };
  let changed = !unchanged();
  const stop = subscribePreferences(() => { if (!unchanged()) changed = true; });
  const current = () => {
    const now = useMessageZapStore.getState();
    const moderation = useModerationStore.getState();
    return !changed && unchanged() && !!relays.length && relays.every(relay => normalizePublicRelayUrl(relay) === relay)
      && recipient.groupId === undefined && messageId === note.id && recipient.messageId === messageId
      && recipientPubkey === author && recipient.recipientPubkey === author && author !== payer
      && payer === scope.account && bridge?.getSessionGeneration() === scope.session && getBridgeImpl() === bridge
      && !moderation.isBlocked(author) && !moderation.isMuted(author) && !bridge.myMutes.get().includes(author)
      && expires > Date.now() / 1000 && now.target === recipient && now.requestId === dialog.requestId;
  };
  return { current, relays, stop };
}
