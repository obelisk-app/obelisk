import { useState, type Dispatch, type SetStateAction } from 'react';
import { useTranslations } from 'next-intl';
import { useVisitor } from '@/services/nostr-bridge';
import type { MessageSticker } from '@/utils/media/tags/sticker-tags';
import type { MessageVoiceNote } from '@/utils/media/tags/voice-note-tags';
import { appendMediaUrls } from '@/utils/chat/composer/draft-text';
import { MAX_COMPOSER_ATTACHMENTS } from '@/constants/chat/composer';
import { errorText } from '@/utils/errors/error-text';

export interface ComposerUploadTargets {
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
export function useComposerUploads({ setDraft, setDraftSticker, setDraftVoiceNote, setSendError, isCurrent = () => true }: ComposerUploadTargets) {
  const t = useTranslations();
  const [uploading, setUploading] = useState(false);
  const visitor = useVisitor();

  async function onPickFiles(files: File[]) {
    if (visitor) return setSendError(t('chat.visitor.text', { characters: visitor.characters }));
    if (files.length === 0 || uploading) return;
    setDraftSticker(null);
    setDraftVoiceNote(null);
    const batch = files.slice(0, MAX_COMPOSER_ATTACHMENTS);
    setUploading(true);
    setSendError(null);
    try {
      const { uploadToBlossom } = await import('@/services/media/blossom');
      const urls = await Promise.all(batch.map((f) => uploadToBlossom(f)));
      if (!isCurrent()) return;
      setDraft((d) => appendMediaUrls(d, urls));
    } catch (err) {
      setSendError(errorText(t, err, 'chat.composer.uploadFailed'));
    } finally {
      setUploading(false);
    }
  }

  async function onVoiceRecorded(file: File, durationSeconds: number) {
    if (visitor) return setSendError(t('chat.visitor.text', { characters: visitor.characters }));
    if (uploading) return;
    setUploading(true);
    setSendError(null);
    try {
      const { uploadToBlossom } = await import('@/services/media/blossom');
      const url = await uploadToBlossom(file);
      if (!isCurrent()) return;
      setDraft(url);
      setDraftSticker(null);
      setDraftVoiceNote({ url, durationSeconds });
    } catch (err) {
      setSendError(errorText(t, err, 'chat.composer.uploadFailed'));
    } finally {
      setUploading(false);
    }
  }

  return { uploading, onPickFiles, onVoiceRecorded };
}
