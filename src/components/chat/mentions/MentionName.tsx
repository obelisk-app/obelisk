'use client';

import { useMessageAuthor } from '@/hooks/chat/message/useMessageAuthor';
import { shortNpub } from '@/utils/message-text/mentions';

/** `@name` for a mentioned key: display name, else name, else a short npub. */
export function MentionName({ pubkey }: { pubkey: string }) {
  const meta = useMessageAuthor(pubkey);
  const name = (meta?.displayName?.trim() || meta?.name?.trim())?.replace(/^@+/, '') || shortNpub(pubkey);
  return <>@{name}</>;
}
