'use client';

/**
 * The engine behind every composer: draft text, uploads, and publishing.
 *
 * There are two composers, because writing a note on a desktop and writing
 * one on a phone are different jobs. Desktop composes *in place*: a card
 * that expands where the compose row was, next to the feed you're replying
 * to, with a live preview and a mouse-sized toolbar. Mobile composes
 * *full-screen*: the keyboard takes half the viewport, so a card floating in
 * a modal leaves a ~120px writing slot, and the toolbar has to be thumb-sized
 * and above the keyboard rather than a row of 24px text buttons.
 *
 * Forking the presentation twice is the point; forking the publish path would
 * be how the two drift. Everything that touches the relay, Blossom, or NIP-92
 * `imeta` lives here and is shared.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import type { Event as NostrEvent } from 'nostr-tools';
import { useTranslations } from 'next-intl';
import { useUploadBatch } from '@/hooks/media/upload/useUploadBatch';
import { useNoteScope } from '@/hooks/social/note/useNoteScope';
import { useHiddenAuthors } from '@/hooks/social/profile/useHiddenAuthors';
import { replyParticipants } from '@/utils/social/thread-replies';
import { mentionedPubkeys } from '@/services/social/nip27';
import { publishNote, publishQuote, publishReply, type Attachment } from '@/services/social/publish';
import { errorText } from '@/utils/errors/error-text';
import { filesFromDataTransfer } from '@/utils/social/data-transfer-files';

export type ComposerMode =
  | { kind: 'note' }
  | { kind: 'reply'; parent: NostrEvent }
  | { kind: 'quote'; target: NostrEvent };

/** How many files one paste/drop/pick can add. */
const MAX_FILES = 4;

/**
 * Measure an image before upload so `imeta` can carry `dim`. Reading it from
 * the local File costs nothing and is the only chance we get: once it's a
 * URL we'd have to download it again to find out.
 */
function measure(file: File): Promise<{ width: number; height: number } | null> {
  return new Promise((resolve) => {
    if (!file.type.startsWith('image/') || typeof URL?.createObjectURL !== 'function') {
      return resolve(null);
    }
    let settled = false;
    let url: string;
    try {
      url = URL.createObjectURL(file);
    } catch {
      return resolve(null);
    }
    const finish = (value: { width: number; height: number } | null) => {
      if (settled) return;
      settled = true;
      try { URL.revokeObjectURL(url); } catch { /* already revoked */ }
      resolve(value);
    };
    // Dimensions are an optimisation for `imeta`, not a precondition for
    // posting: an image that never fires load or error must not strand the
    // upload behind a promise that never settles.
    const timer = setTimeout(() => finish(null), 3000);
    const img = new Image();
    img.onload = () => { clearTimeout(timer); finish({ width: img.naturalWidth, height: img.naturalHeight }); };
    img.onerror = () => { clearTimeout(timer); finish(null); };
    img.src = url;
  });
}

export function useNoteDraft({
  mode = { kind: 'note' },
  onPublished,
  autoFocus = false,
}: {
  mode?: ComposerMode;
  onPublished?: (event: NostrEvent) => void;
  autoFocus?: boolean;
}) {
  const t = useTranslations();
  const scope = useNoteScope();
  const [draft, setDraft] = useState('');
  const hiddenAuthors = useHiddenAuthors();
  const hidden = useMemo(() => new Set(hiddenAuthors), [hiddenAuthors]);
  const parent = mode.kind === 'reply' ? mode.parent : null;
  const participants = useMemo(() => parent && !hidden.has(parent.pubkey) ? replyParticipants(parent, hidden) : null, [parent, hidden]);
  const review = useMemo(() => participants && draft.trim() ? {
    people: [...new Set([...participants, ...mentionedPubkeys(draft.trim())])], relays: scope.relays,
  } : null, [participants, draft, scope.relays]);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sensitive, setSensitive] = useState(false);
  const [dragging, setDragging] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const start = useUploadBatch(mode.kind === 'note' ? 'note' : mode.kind === 'reply' ? `reply:${mode.parent.id}` : `quote:${mode.target.id}`);

  useEffect(() => {
    if (autoFocus) textareaRef.current?.focus();
  }, [autoFocus]);

  /** Wrap the selection in markdown, keeping the caret where the writer left it. */
  const wrapSelection = (before: string, after = before) => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const next = draft.slice(0, start) + before + draft.slice(start, end) + after + draft.slice(end);
    setDraft(next);
    requestAnimationFrame(() => {
      textarea.focus();
      textarea.setSelectionRange(start + before.length, end + before.length);
    });
  };

  const uploadFiles = async (files: FileList | File[] | null) => {
    if (!files?.length || busy) return;
    const selection = start();
    setBusy(true);
    setError(null);
    try {
      const picked = [...files].slice(0, MAX_FILES);
      const dimensions = await Promise.all(picked.map(measure));
      const urls = await selection.uploadAll(picked);
      const uploaded = picked.map((file, index) => ({
        url: urls[index], mimeType: file.type || null,
        width: dimensions[index]?.width ?? null, height: dimensions[index]?.height ?? null,
      } satisfies Attachment));
      if (!selection.isCurrent()) return;
      setAttachments((current) => [...current, ...uploaded]);
      // The bare URL stays in content: that's the universal read path for
      // every client that doesn't parse imeta.
      setDraft((current) => [current.trim(), ...uploaded.map((a) => a.url)].filter(Boolean).join('\n'));
    } catch (uploadError) {
      if (selection.isCurrent()) setError(errorText(t, uploadError, 'social.uploadFailed'));
    } finally {
      if (selection.finish()) {
        setBusy(false);
        if (fileRef.current) fileRef.current.value = '';
      }
    }
  };

  const onPaste = (event: React.ClipboardEvent) => {
    const files = filesFromDataTransfer(event.clipboardData);
    if (files.length === 0) return;
    // Only swallow the event when we actually took an image: pasting text
    // alongside an image must still land in the textarea.
    event.preventDefault();
    void uploadFiles(files);
  };

  const onDrop = (event: React.DragEvent) => {
    const files = filesFromDataTransfer(event.dataTransfer);
    if (files.length === 0) return;
    event.preventDefault();
    setDragging(false);
    void uploadFiles(files);
  };

  const onDragOver = (event: React.DragEvent) => {
    if (!event.dataTransfer?.types?.includes('Files')) return;
    event.preventDefault();
    setDragging(true);
  };

  const submit = async (event?: React.FormEvent) => {
    event?.preventDefault();
    const content = draft.trim();
    if (!content || busy) return;
    setBusy(true);
    setError(null);
    try {
      // `null` means "no warning"; a string (possibly empty) triggers the
      // content-warning + #nsfw tag pair.
      const contentWarning = sensitive ? '' : null;
      let published: NostrEvent;
      if (mode.kind === 'reply') {
        published = await publishReply(mode.parent, content, { attachments, contentWarning, scope, hidden });
      } else if (mode.kind === 'quote') {
        published = await publishQuote(mode.target, content, { attachments, contentWarning, scope });
      } else {
        published = await publishNote(content, attachments, { contentWarning });
      }
      setDraft('');
      setAttachments([]);
      setSensitive(false);
      onPublished?.(published);
    } catch (publishError) {
      setError(errorText(t, publishError, 'social.actionFailed'));
    } finally {
      setBusy(false);
    }
  };

  const placeholder = mode.kind === 'reply'
    ? t('social.replyPlaceholder')
    : mode.kind === 'quote'
      ? t('social.quotePlaceholder')
      : t('social.postPlaceholder');

  return {
    draft,
    setDraft,
    attachments,
    busy,
    error,
    sensitive,
    setSensitive,
    dragging,
    setDragging,
    textareaRef,
    fileRef,
    wrapSelection,
    uploadFiles,
    onPaste,
    onDrop,
    onDragOver,
    submit,
    review,
    placeholder,
    canPost: draft.trim().length > 0 && !busy && (!parent || !!participants),
  };
}
