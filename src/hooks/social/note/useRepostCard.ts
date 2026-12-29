import { useMemo } from 'react';
import type { Event as NostrEvent } from 'nostr-tools';
import { useNotePreview } from './useNotePreview';
import { bodyClickHandler } from '@/utils/social/note-card';
import { uniqueReposters } from '@/utils/social/reposters';

/**
 * A repost row's view model: the verified embedded note (or null), the
 * target from the `e` tag, everyone who reposted it, and the row's click.
 *
 * `embeddedRepostEvent` only returns a note whose signature verifies and
 * whose id matches the wrapper's `e` tag; the pool never saw the inner
 * event, so this is where it gets checked. A forged blob comes back null and
 * an empty or forged wrapper falls through to the shared reference loader.
 */
export function useRepostCard({
  note,
  reposters,
  onOpenNote,
}: {
  note: NostrEvent;
  reposters?: readonly string[];
  onOpenNote?: (id: string) => void;
}) {
  const { note: inner, loading, retry, open } = useNotePreview(null, note);
  // The row's own author first, then anyone else who reposted the same note.
  const everyone = useMemo(() => uniqueReposters(note.pubkey, reposters), [note.pubkey, reposters]);
  return {
    inner,
    everyone,
    loading, retry,
    /**
     * The reposted note is the content of this row, so the row opens it. The
     * inner card renders with `nested` and has no handler of its own, so this
     * is the single owner of a body click, and `bodyClickHandler` steps aside
     * for the real controls inside, including the inner timestamp button.
     */
    openReposted: bodyClickHandler(onOpenNote && inner ? () => open(onOpenNote) : undefined),
  };
}
