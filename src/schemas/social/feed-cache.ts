import { FEED_KINDS } from '@/constants/social/kinds';
import { KIND_FILE_METADATA } from '@/constants/nostr/nip-kinds';
import type { Event as NostrEvent } from 'nostr-tools';

export type CachedNote = Omit<NostrEvent, 'sig'>;

/** Display-only snapshot. Reject malformed tags, private mail and group traffic. */
export function isCachedNote(value: unknown): value is CachedNote {
  return isPublicReference(value) && value.kind !== KIND_FILE_METADATA;
}

export function isPublicReference(value: unknown): value is CachedNote {
  const note = value as CachedNote | null;
  return !!note && typeof note.id === 'string' && !!note.id && typeof note.pubkey === 'string' && !!note.pubkey
    && typeof note.content === 'string' && Number.isSafeInteger(note.created_at)
    && (FEED_KINDS.includes(note.kind) || note.kind === KIND_FILE_METADATA)
    && Array.isArray(note.tags) && note.tags.every(tag => Array.isArray(tag) && tag[0] !== 'h'
      && tag.every(field => typeof field === 'string'));
}
