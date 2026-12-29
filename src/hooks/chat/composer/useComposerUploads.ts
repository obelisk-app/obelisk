import { useState, type Dispatch, type SetStateAction } from 'react';
import { useTranslations } from 'next-intl';
import { useVisitor } from '@/services/nostr-bridge';
import type { MessageSticker } from '@/utils/media/tags/sticker-tags';
import type { MessageVoiceNote } from '@/utils/media/tags/voice-note-tags';
import { appendMediaUrls } from '@/utils/chat/composer/draft-text';
import { MAX_COMPOSER_ATTACHMENTS } from '@/constants/chat/composer';
import { errorText } from '@/utils/errors/error-text';
import { useUploadBatch } from '@/hooks/media/upload/useUploadBatch';

export interface ComposerUploadTargets {
  draftScope?: object;
  isCurrent?: () => boolean;
  setDraft: Dispatch<SetStateAction<string>>;
  setDraftSticker: Dispatch<SetStateAction<MessageSticker | null>>;
  setDraftVoiceNote: Dispatch<SetStateAction<MessageVoiceNote | null>>;
  setSendError: Dispatch<SetStateAction<string | null>>;
}

/**
 * Blossom uploads for the composer: picked or pasted files become inline
 * URLs in the draft (renderers show bare media URLs as media, NIP-92-style),
 * a recorded voice note becomes the whole draft. One upload at a time;
 * failures land in `sendError` for the skin to show.
 */
export function useComposerUploads({ setDraft, setDraftSticker, setDraftVoiceNote, setSendError, draftScope, isCurrent }: ComposerUploadTargets) {
  const t = useTranslations();
  const [uploading, setUploading] = useState(false);
  const visitor = useVisitor();
  const start = useUploadBatch(draftScope, isCurrent);

  async function onPickFiles(files: File[]) {
    if (visitor) return setSendError(t('chat.visitor.text', { characters: visitor.characters }));
    if (files.length === 0 || uploading) return;
    const selection = start();
    const batch = files.slice(0, MAX_COMPOSER_ATTACHMENTS);
    setUploading(true);
    setSendError(null);
    try {
      const urls = await selection.uploadAll(batch);
      if (!selection.isCurrent()) return;
      setDraftSticker(null);
      setDraftVoiceNote(null);
      setDraft((d) => appendMediaUrls(d, urls));
    } catch (err) {
      if (selection.isCurrent()) setSendError(errorText(t, err, 'chat.composer.uploadFailed'));
    } finally {
      if (selection.finish()) setUploading(false);
    }
  }

  async function onVoiceRecorded(file: File, durationSeconds: number) {
    if (visitor) return setSendError(t('chat.visitor.text', { characters: visitor.characters }));
    if (uploading) return;
    const selection = start();
    setUploading(true);
    setSendError(null);
    try {
      const url = await selection.upload(file);
      if (!selection.isCurrent()) return;
      setDraft(url);
      setDraftSticker(null);
      setDraftVoiceNote({ url, durationSeconds });
    } catch (err) {
      if (selection.isCurrent()) setSendError(errorText(t, err, 'chat.composer.uploadFailed'));
    } finally {
      if (selection.finish()) setUploading(false);
    }
  }

  return { uploading, onPickFiles, onVoiceRecorded };
}
