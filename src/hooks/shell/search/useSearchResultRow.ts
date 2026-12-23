'use client';

import { formatPubkey } from '@nostr-wot/data';
import type { JsSearchHit } from '@/services/nostr-bridge';
import { useMessageAuthor } from '@/hooks/chat/message/useMessageAuthor';
import { useMentionPreview } from '@/hooks/chat/mentions/useMentionPreview';
import type { SearchTerm } from '@/utils/chat/search/search-query';
import { messageExcerpt } from '@/utils/chat/search/message-excerpt';
import { useFormat } from '@/hooks/common/useFormat';
import { displayNameFor } from '@/utils/identity/display-name';

/**
 * One message hit: its author's name, its channel and its time.
 * `formatPubkey` gives `npub1abc…xyz`; a raw hex slice is not an identity a
 * human can recognise or copy.
 */
export function useSearchResultRow(msg: JsSearchHit, groupName: string | null, terms: readonly SearchTerm[] = []) {
  const { formatDateTime } = useFormat();
  const meta = useMessageAuthor(msg.pubkey);
  const segments = useMentionPreview(msg.content, terms.length ? Infinity : 160);
  return {
    excerpt: messageExcerpt(segments, terms),
    name: displayNameFor(msg.pubkey, meta),
    channel: groupName ?? (msg.groupId ? (/^[a-f\d]{64}$/i.test(msg.groupId) ? formatPubkey(msg.groupId) : msg.groupId) : '?'),
    time: formatDateTime(msg.createdAt),
  };
}
