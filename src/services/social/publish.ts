/**
 * Every social write, in one place, with the wire format other clients expect.
 *
 * This file is the single source of truth for tag shapes. If Primal, Amethyst
 * or Damus render something from Obelisk in the wrong place, the bug is here,
 * and `publish.test.ts` asserts these shapes exactly, because a malformed
 * reply tag is invisible locally and only shows up as a thread that other
 * clients scatter.
 *
 * Relay scope: social events go out with `mode: 'replace'` against the social
 * relay set. `'merge'` (the default) would union in `this.relays` (the active
 * NIP-29 group relay) and leak kind-1 traffic onto a group relay that has no
 * business carrying it. See CLAUDE.md "Single-relay rule".
 */

import type { Event as NostrEvent } from 'nostr-tools';
import { getBridgeImpl } from '@/services/nostr-bridge';
import { getPreferences } from '@/services/preferences/preferences';
import { useModerationStore } from '@/store/moderation';
import { verifiedActionTarget, type NoteScope } from './note-preview';
import { KIND_TEXT_NOTE, KIND_REPOST, KIND_GENERIC_REPOST, KIND_REACTION, KIND_EVENT_DELETION, KIND_LONG_FORM } from '@/constants/nostr/nip-kinds';
import { replyExpiry, replyParticipants, threadAddress } from '@/utils/social/thread-replies';
import { hashtagTags } from './profile-feed';
import { encodeEventRef, mentionedPubkeys, referencedEvents } from './nip27';
import { contentWarningTags } from './sensitive';
import { CLIENT_TAG } from '@/constants/social/publish';

export type Attachment = {
  url: string;
  mimeType?: string | null;
  width?: number | null;
  height?: number | null;
  sha256?: string | null;
  alt?: string | null;
};

async function publish(
  template: { kind: number; content: string; tags: string[][] },
  review?: { scope: NoteScope; target: NostrEvent; inherited?: ReadonlySet<string> },
): Promise<NostrEvent> {
  const bridge = getBridgeImpl();
  if (!bridge) throw new DOMException('Feed context changed', 'AbortError');
  // Appended centrally so a new publish helper cannot forget it.
  const tags = template.tags.some((tag) => tag[0] === 'client')
    ? template.tags
    : [...template.tags, CLIENT_TAG];
  const scope = review?.scope;
  const relays = [...(scope?.relays ?? getPreferences().socialRelays)];
  const expires = review ? replyExpiry(review.target) : Infinity;
  const people = review ? [...(review.inherited ?? [review.target.pubkey])] : [];

  // A public viewer can read a link's hints. Only the reader's feed relays
  // are approved for this write, even when the signer takes a while.
  const guard = bridge.captureSessionGuard();
  const assertCurrent = () => {
    guard();
    const selected = getPreferences().socialRelays;
    const moderation = useModerationStore.getState();
    if (getBridgeImpl() !== bridge || !bridge.isLoggedIn.get() || !relays.length || selected.length !== relays.length
        || relays.some(url => !selected.includes(url)) || expires <= Date.now() / 1000
        || (scope && (!scope.account || bridge.myPubkey.get() !== scope.account || bridge.getSessionGeneration() !== scope.session))
        || people.some(key => moderation.isBlocked(key) || moderation.isMuted(key) || bridge.myMutes.get().includes(key))) {
      throw new DOMException('Feed context changed', 'AbortError');
    }
  };
  assertCurrent();
  // Only the heart owns its activity feedback. Other writes retain the
  // bridge's signing and relay status, including unsigned-draft failures.
  return bridge.publishEvent({ ...template, tags }, {
    extraRelays: relays, mode: 'replace', ...(template.kind === KIND_REACTION && template.content === '+' && { quiet: true }), assertCurrent,
  });
}

/**
 * NIP-92 `imeta`. One tag per attachment, space-delimited `key value` pairs
 * inside a single tag array. Amethyst and Primal use `dim`/`blurhash` to
 * reserve layout space before the image loads, which is why a feed that omits
 * imeta visibly janks in those clients.
 *
 * The bare URL stays in `content` regardless; that is still the universal
 * read path for every client that doesn't parse imeta.
 */
export function imetaTag(attachment: Attachment): string[] {
  const parts = [`url ${attachment.url}`];
  if (attachment.mimeType) parts.push(`m ${attachment.mimeType}`);
  if (attachment.width && attachment.height) {
    parts.push(`dim ${attachment.width}x${attachment.height}`);
  }
  if (attachment.sha256) parts.push(`x ${attachment.sha256}`);
  if (attachment.alt) parts.push(`alt ${attachment.alt}`);
  return ['imeta', ...parts];
}

/** `p` tags for everyone mentioned inline, so they actually get notified. */
function mentionTags(content: string): string[][] {
  return mentionedPubkeys(content).map((pubkey) => ['p', pubkey]);
}

/** `q` tags for every inline event reference (NIP-18 quote tags). */
function quoteTags(content: string): string[][] {
  return referencedEvents(content).map(({ id, author, relays }) => [
    'q',
    id,
    relays[0] ?? '',
    author ?? '',
  ]);
}

export function buildNoteTags(
  content: string,
  attachments: readonly Attachment[] = [],
  opts: { contentWarning?: string | null } = {},
): string[][] {
  const tags = [
    ...hashtagTags(content),
    ...mentionTags(content),
    ...quoteTags(content),
    ...attachments.map(imetaTag),
  ];
  if (opts.contentWarning !== undefined && opts.contentWarning !== null) {
    tags.push(...contentWarningTags(opts.contentWarning, tags));
  }
  return tags;
}

export function publishNote(
  content: string,
  attachments: readonly Attachment[] = [],
  opts: { contentWarning?: string | null } = {},
): Promise<NostrEvent> {
  return publish({
    kind: KIND_TEXT_NOTE,
    content,
    tags: buildNoteTags(content, attachments, opts),
  });
}

/**
 * NIP-10 reply tags, marked form only.
 *
 * Rules that matter for interop:
 *  - A top-level reply carries ONLY a `root` marker. Emitting both root and
 *    reply pointing at the same id makes some clients render it as a reply to
 *    itself.
 *  - A nested reply carries `root` AND `reply`.
 *  - Notify the parent author and up to 32 eligible participants, matching
 *    Communities. A third party cannot supply aliases or relay hints.
 *  - Never emit positional (unmarked) e-tags.
 */
export function buildReplyTags(
  parent: Pick<NostrEvent, 'id' | 'pubkey' | 'tags' | 'kind'>,
  opts: { relayHint?: string; hidden?: ReadonlySet<string> } = {},
): string[][] {
  const hint = opts.relayHint ?? '';
  const roots = parent.kind === KIND_TEXT_NOTE ? parent.tags.filter(tag => tag[0] === 'e' && tag[3] === 'root') : [];
  const rootId = roots.length === 1 ? roots[0][1] : undefined;
  const rootAuthor = roots[0]?.[4] ?? '';

  const tags: string[][] = [];
  if (rootId && /^[a-f0-9]{64}$/.test(rootId) && rootId !== parent.id) {
    tags.push(['e', rootId, hint, 'root', /^[a-f0-9]{64}$/.test(rootAuthor) ? rootAuthor : '']);
    tags.push(['e', parent.id, hint, 'reply', parent.pubkey]);
  } else {
    // Replying to a thread root: root marker only.
    tags.push(['e', parent.id, hint, 'root', parent.pubkey]);
  }

  for (const pubkey of replyParticipants(parent, opts.hidden)) tags.push(['p', pubkey]);

  return tags;
}

export async function publishReply(
  parent: NostrEvent,
  content: string,
  opts: { scope: NoteScope; hidden?: ReadonlySet<string>; relayHint?: string; attachments?: readonly Attachment[]; contentWarning?: string | null },
): Promise<NostrEvent> {
  const target = await verifiedActionTarget(parent, opts.scope);
  if (!target || opts.hidden?.has(target.pubkey)) throw new Error('Unverified reply target');
  const replyTags = buildReplyTags(target, opts);
  const taggedPubkeys = new Set(
    replyTags.filter((tag) => tag[0] === 'p').map((tag) => tag[1]),
  );
  const extra = buildNoteTags(content, opts.attachments ?? [], opts)
    // Don't duplicate a `p` the reply tags already carry.
    .filter((tag) => !(tag[0] === 'p' && taggedPubkeys.has(tag[1])));
  return publish({ kind: KIND_TEXT_NOTE, content, tags: [...replyTags, ...extra] }, { scope: opts.scope, target, inherited: taggedPubkeys });
}

/**
 * NIP-18 reserves kind 6 for text notes. Kind 16 names the other kind in
 * k. Keep e for the selected revision even when adding an article address.
 */
export function buildRepostTags(
  note: NostrEvent,
  opts: { relayHint?: string } = {},
): string[][] {
  const hint = opts.relayHint ?? '';
  const tags = [['e', note.id, hint], ['p', note.pubkey]];
  if (note.kind !== KIND_TEXT_NOTE) tags.push(['k', String(note.kind)]);
  const address = threadAddress(note);
  if (address) tags.push(['a', address, hint]);
  return tags;
}

export async function publishRepost(
  note: NostrEvent,
  opts: { scope: NoteScope; relayHint?: string },
): Promise<NostrEvent> {
  const target = await verifiedActionTarget(note, opts.scope);
  if (!target) throw new Error('Unverified repost target');
  return publish({
    kind: target.kind === KIND_TEXT_NOTE ? KIND_REPOST : KIND_GENERIC_REPOST,
    content: JSON.stringify(target),
    tags: buildRepostTags(target, opts),
  }, { scope: opts.scope, target });
}

/**
 * Quote post: a kind 1 carrying a `q` tag plus an inline `nostr:nevent…`.
 *
 * Deliberately NOT an `e` tag with a `mention` marker: that form gets pulled
 * into the thread as a reply by several clients, which is exactly what the
 * `q` tag exists to prevent.
 */
export async function publishQuote(
  note: NostrEvent,
  comment: string,
  opts: { scope: NoteScope; relayHint?: string; attachments?: readonly Attachment[]; contentWarning?: string | null },
): Promise<NostrEvent> {
  const target = await verifiedActionTarget(note, opts.scope);
  if (!target) throw new Error('Unverified quote target');
  const relays = opts.relayHint ? [opts.relayHint] : [];
  const ref = encodeEventRef(target.id, { relays, author: target.pubkey });
  const content = comment.trim() ? `${comment.trim()}\n\n${ref}` : ref;
  const tags = buildNoteTags(content, opts.attachments ?? [], opts);
  // `buildNoteTags` already derives the q tag from the inline reference, but
  // add the author p-tag so the quoted user is notified.
  if (!tags.some((tag) => tag[0] === 'p' && tag[1] === target.pubkey)) {
    tags.push(['p', target.pubkey]);
  }
  return publish({ kind: KIND_TEXT_NOTE, content, tags }, { scope: opts.scope, target });
}

/**
 * NIP-25 reaction. Default content is `"+"`, which every client reads as a
 * like. `"❤️"` is spec-legal but means "emoji reaction, NOT a like"; the
 * old code sent a heart and it showed up in other clients as an emoji rather
 * than a like, undercounting the note.
 */
export function buildReactionTags(
  note: Pick<NostrEvent, 'id' | 'pubkey' | 'kind'> & { tags?: string[][] },
  opts: { relayHint?: string } = {},
): string[][] {
  const kind = note.kind ?? KIND_TEXT_NOTE;
  const tags: string[][] = [['e', note.id, opts.relayHint ?? '']];
  // Addressable targets (e.g. kind 30023 long-form) need an `a` coordinate
  // IN ADDITION TO the `e` tag, not instead of it. Primal iOS emits `a`
  // alone, and Damus only ever reads `e`, so those reactions are invisible
  // in Damus. Emitting both is what reaches everyone.
  if (kind === KIND_LONG_FORM) {
    const address = threadAddress({ kind, pubkey: note.pubkey, tags: note.tags ?? [] });
    if (address) tags.push(['a', address, opts.relayHint ?? '']);
  } else if (kind >= 30000 && kind < 40000) {
    const identifier = note.tags?.find((tag) => tag[0] === 'd')?.[1] ?? '';
    tags.push(['a', `${kind}:${note.pubkey}:${identifier}`, opts.relayHint ?? '']);
  }
  tags.push(['p', note.pubkey]);
  tags.push(['k', String(kind)]);
  return tags;
}

/**
 * The event a reaction points at.
 *
 * Damus copies EVERY `e` and `p` tag off the target into its reaction and
 * appends the real target last, so a naive "first e tag" read picks the wrong
 * event. NIP-25 requires the target to be last, so last-wins is the correct
 * read for every client.
 */
export function reactionTargetId(reaction: Pick<NostrEvent, 'tags'>): string | null {
  let last: string | null = null;
  for (const tag of reaction.tags) {
    if (tag[0] === 'e' && tag[1]) last = tag[1];
  }
  return last;
}

export async function publishReaction(
  note: NostrEvent,
  opts: { scope: NoteScope; content?: string; relayHint?: string; emojiUrl?: string },
): Promise<NostrEvent> {
  const content = opts.content ?? '+';
  const target = await verifiedActionTarget(note, opts.scope);
  if (!target) throw new Error('Unverified reaction target');
  const tags = buildReactionTags(target, opts);
  const shortcode = /^:([a-z0-9_+-]+):$/i.exec(content)?.[1];
  if (shortcode && opts.emojiUrl) tags.push(['emoji', shortcode, opts.emojiUrl]);
  return publish({ kind: KIND_REACTION, content, tags }, { scope: opts.scope, target });
}

/** NIP-09 delete request for one of the user's own notes. */
export function publishDelete(
  note: Pick<NostrEvent, 'id' | 'kind'>,
  reason = '',
): Promise<NostrEvent> {
  return publish({
    kind: KIND_EVENT_DELETION,
    content: reason,
    tags: [['e', note.id], ['k', String(note.kind ?? KIND_TEXT_NOTE)]],
  });
}
