import type { Event as NostrEvent } from 'nostr-tools';
import type { NoteScope } from '@/services/social/note-preview';

/** Only a channel target can have an h tag. A public receipt is tied to
 * the selected revision, its author and the reader's feed destinations. */
export type ZapRecipient = { recipientPubkey: string } & (
  | { groupId: string; messageId?: string | null; post?: never }
  | { groupId?: never; messageId: string; post: { note: NostrEvent; scope: NoteScope } }
);
