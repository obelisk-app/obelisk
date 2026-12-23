'use client';

import Button from '@/components/ui/buttons/Button';
import { useChatStore } from '@/store/chat';
import { MentionName } from '@/components/chat/mentions/MentionName';

export function MentionChip({ pubkey }: { pubkey: string }) {
  const openProfilePopup = useChatStore((s) => s.openProfilePopup);
  return (
    <Button
      variant="bare"
      type="button"
      onClick={(event) => openProfilePopup(pubkey, { x: event.clientX, y: event.clientY })}
      // Same reason as the hashtag anchor in the markdown components: a
      // mention is one token, and the note body's inherited
      // `overflow-wrap: anywhere` would otherwise split a display name down
      // the middle.
      className="message-mention bg-lc-green/20 text-lc-green rounded px-1 py-0.5 text-sm font-medium hover:bg-lc-green/30 transition-colors cursor-pointer [overflow-wrap:normal] [word-break:normal]"
      data-testid="mention-highlight"
    >
      <MentionName pubkey={pubkey} />
    </Button>
  );
}
