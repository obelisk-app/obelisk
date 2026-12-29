import type { NostrRef } from '@/services/social/nip27';
import { sensitiveInfo } from '@/services/social/sensitive';
import { useModerationStore } from '@/store/moderation';
import { useAuthor } from '@/hooks/social/profile/useAuthor';
import { useNotePreview } from '@/hooks/social/note/useNotePreview';
import { displayNameFor } from '@/utils/identity/display-name';
import { noteSnippet } from '@/utils/social/note-refs';

/**
 * Quotes and replies use the same author, portrait and short preview. Never
 * attribute the fetched text to an unverified author hint from the wrapper.
 * A null id asks for just the profile on a surface with no thread reader.
 */
export function useEventRefChip(refValue: { id: string | null; author: string | null } | Extract<NostrRef, { type: 'address' }>) {
  const target = 'id' in refValue ? refValue.id : `${refValue.kind}:${refValue.pubkey}:${refValue.identifier}`;
  const { note, loading, retry, open } = useNotePreview(target);
  const hint = 'id' in refValue ? refValue.author : refValue.pubkey;
  const hidden = useModerationStore(s => !!hint && (s.isBlocked(hint) || s.isMuted(hint)));
  const authorPubkey = note?.pubkey ?? ((!target || loading) && !hidden ? hint : null);
  const meta = useAuthor(authorPubkey);
  const sensitive = !!note?.tags && sensitiveInfo(note).sensitive;
  return {
    authorPubkey, picture: note || !target ? meta?.picture : null,
    name: authorPubkey ? displayNameFor(authorPubkey, meta) : null,
    snippet: sensitive ? undefined : noteSnippet(note?.tags?.find(tag => tag[0] === 'title')?.[1] || note?.content),
    sensitive, loading, retry, open, id: note?.id,
  };
}
